import { prisma } from "../config/database.js";
import type { ScheduleRecurrence } from "../generated/prisma/client.js";
import {
  mcpAddAppointmentSchema,
  mcpCreateCarePlanSchema,
  mcpGetAdherenceReportSchema,
  mcpListMedicinesSchema,
  mcpListPeopleSchema,
  mcpLogVitalsSchema,
  mcpUpdateMedicineSchema,
} from "../schemas/mcp.schema.js";
import { ValidationError } from "../utils/errors.js";
import {
  addDaysToLocalDate,
  dateOnlyToLocalString,
  getLocalDateString,
  localDateStringToDateOnly,
} from "../utils/timezone.js";
import { recordAuditLog } from "./audit.service.js";
import {
  assertMedicineAccess,
  assertPersonAccess,
} from "./authorization.service.js";
import { getAdherenceReport } from "./report.service.js";
import { generateDosesForScheduleTx, normalizeTimes } from "./schedule.service.js";

const WEEKDAY_MAP: Record<string, number> = {
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
};

function mapWeekdaysToScheduleRule(days: string[]): {
  recurrenceType: ScheduleRecurrence;
  daysOfWeek: number[];
} {
  if (days.length === 0) {
    return { recurrenceType: "DAILY", daysOfWeek: [] };
  }
  const nums = Array.from(
    new Set(
      days
        .map((d) => WEEKDAY_MAP[d])
        .filter((n): n is number => n !== undefined),
    ),
  ).sort();

  if (nums.length === 7) {
    return { recurrenceType: "DAILY", daysOfWeek: [] };
  }
  return { recurrenceType: "CUSTOM_DAYS", daysOfWeek: nums };
}

function parseMcpInput<T>(
  schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: Array<{ path: PropertyKey[]; message: string }> } } },
  raw: unknown,
): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ValidationError(
      "MCP tool input validation failed",
      parsed.error.issues.map((i) => ({
        path: i.path.join("."),
        message: i.message,
      })),
    );
  }
  return parsed.data;
}

/**
 * MCP Tool: list_people
 * Returns all care recipients the authenticated user can access so Claude can
 * discover valid person IDs from natural names like "Dad" or "Mom".
 */
export async function mcpListPeople(actorUserId: string, rawInput: unknown) {
  parseMcpInput(mcpListPeopleSchema, rawInput ?? {});
  const people = await prisma.person.findMany({
    where: {
      archivedAt: null,
      OR: [
        { ownerId: actorUserId },
        { memberships: { some: { userId: actorUserId } } },
      ],
    },
    select: {
      id: true,
      fullName: true,
      preferredName: true,
      relationship: true,
      timezone: true,
    },
    orderBy: { createdAt: "asc" },
  });
  return { people };
}

/**
 * MCP Tool: list_medicines
 * Lists medicines and active schedules for an authorized care recipient so Claude
 * can reference medicine IDs when updating or reviewing a care plan.
 */
export async function mcpListMedicines(actorUserId: string, rawInput: unknown) {
  const input = parseMcpInput(mcpListMedicinesSchema, rawInput);
  const { person } = await assertPersonAccess(actorUserId, input.person, "READ");
  const medicines = await prisma.medicine.findMany({
    where: { personId: person.id },
    include: {
      schedules: { where: { isActive: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return {
    person: {
      id: person.id,
      fullName: person.fullName,
      preferredName: person.preferredName,
    },
    medicines: medicines.map((m) => ({
      id: m.id,
      name: m.name,
      prescribedDose: m.prescribedDose,
      form: m.form,
      instructions: m.instructions,
      status: m.status,
      isVerified: m.isVerified,
      source: m.source,
      schedules: m.schedules.map((s) => ({
        id: s.id,
        times: s.times,
        recurrenceType: s.recurrenceType,
        daysOfWeek: s.daysOfWeek,
      })),
    })),
  };
}

/**
 * MCP Tool: create_care_plan
 * Validates recipient and medicines, stores care plan in DRAFT / unverified state,
 * and requires human family review before activating reminder schedules.
 */
export async function mcpCreateCarePlan(actorUserId: string, rawInput: unknown) {
  const input = parseMcpInput(mcpCreateCarePlanSchema, rawInput);
  const { person } = await assertPersonAccess(
    actorUserId,
    input.person,
    "MANAGE_MEDICINES",
  );

  if (input.family_contacts.length > 0) {
    await assertPersonAccess(actorUserId, input.person, "MANAGE_CONTACTS");
  }

  const todayLocal = getLocalDateString(new Date(), person.timezone);

  return prisma.$transaction(async (tx) => {
    const createdMedicines = [];

    for (const med of input.medicines) {
      const medicine = await tx.medicine.create({
        data: {
          personId: person.id,
          createdByUserId: actorUserId,
          name: med.name,
          prescribedDose: med.dose,
          instructions: med.notes ?? null,
          status: "DRAFT",
          isVerified: false,
          source: "MCP_DRAFT",
        },
      });

      const { recurrenceType, daysOfWeek } = mapWeekdaysToScheduleRule(med.days);
      const startStr = med.startDate ?? todayLocal;
      const startDate = localDateStringToDateOnly(startStr);
      const endDate = med.durationDays
        ? localDateStringToDateOnly(
            addDaysToLocalDate(startStr, med.durationDays - 1),
          )
        : null;

      const schedule = await tx.medicineSchedule.create({
        data: {
          medicineId: medicine.id,
          times: normalizeTimes(med.times),
          daysOfWeek,
          recurrenceType,
          startDate,
          endDate,
          durationDays: med.durationDays ?? null,
          isActive: true,
        },
      });

      createdMedicines.push({ medicine, schedule });
    }

    const createdContacts = [];
    for (const contact of input.family_contacts) {
      if (!contact.email && !contact.phone) continue;
      const created = await tx.familyContact.create({
        data: {
          personId: person.id,
          name: contact.name,
          relationship: contact.relationship ?? null,
          email: contact.email ?? null,
          phone: contact.phone ?? null,
          role: "CAREGIVER",
        },
      });
      createdContacts.push(created);
    }

    await recordAuditLog({
      actorUserId,
      actorType: "MCP_SERVICE",
      personId: person.id,
      entityType: "CarePlanDraft",
      entityId: person.id,
      action: "MCP_CARE_PLAN_DRAFT_CREATED",
      metadata: {
        medicineCount: createdMedicines.length,
        contactCount: createdContacts.length,
      },
      tx,
    });

    return {
      personId: person.id,
      status: "DRAFT_PENDING_HUMAN_REVIEW",
      requiresHumanConfirmation: true,
      medicines: createdMedicines.map((item) => ({
        id: item.medicine.id,
        name: item.medicine.name,
        prescribedDose: item.medicine.prescribedDose,
        instructions: item.medicine.instructions,
        status: item.medicine.status,
        isVerified: item.medicine.isVerified,
        scheduleId: item.schedule.id,
        times: item.schedule.times,
      })),
      familyContacts: createdContacts,
    };
  });
}

/**
 * MCP Tool: update_medicine
 * Updates medicine details and optionally supersedes its active schedule while preserving history.
 */
export async function mcpUpdateMedicine(actorUserId: string, rawInput: unknown) {
  const input = parseMcpInput(mcpUpdateMedicineSchema, rawInput);
  const { medicine } = await assertMedicineAccess(
    actorUserId,
    input.medicineId,
    "MANAGE_MEDICINES",
  );
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const updatedMedicine = await tx.medicine.update({
      where: { id: medicine.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.dose !== undefined ? { prescribedDose: input.dose } : {}),
        ...(input.notes !== undefined ? { instructions: input.notes } : {}),
      },
    });

    let updatedSchedule = null;
    const hasScheduleUpdates =
      input.times !== undefined ||
      input.days !== undefined ||
      input.startDate !== undefined ||
      input.endDate !== undefined ||
      input.durationDays !== undefined;

    if (hasScheduleUpdates) {
      const currentSchedule = await tx.medicineSchedule.findFirst({
        where: { medicineId: medicine.id, isActive: true },
        orderBy: { createdAt: "desc" },
      });

      if (currentSchedule) {
        await tx.medicineSchedule.update({
          where: { id: currentSchedule.id },
          data: { isActive: false, supersededAt: now },
        });
        await tx.doseLog.updateMany({
          where: {
            scheduleId: currentSchedule.id,
            status: "UPCOMING",
            scheduledAt: { gt: now },
          },
          data: { status: "CANCELLED" },
        });
      }

      const rule = input.days
        ? mapWeekdaysToScheduleRule(input.days)
        : {
            recurrenceType: currentSchedule?.recurrenceType ?? "DAILY",
            daysOfWeek: currentSchedule?.daysOfWeek ?? [],
          };

      const startStr =
        input.startDate ??
        (currentSchedule
          ? dateOnlyToLocalString(currentSchedule.startDate)
          : getLocalDateString(now, medicine.person.timezone));

      const nextDuration =
        input.durationDays !== undefined
          ? input.durationDays
          : (currentSchedule?.durationDays ?? null);

      let nextEndDate: Date | null = currentSchedule?.endDate ?? null;
      if (input.endDate !== undefined) {
        nextEndDate = input.endDate
          ? localDateStringToDateOnly(input.endDate)
          : null;
      } else if (nextDuration !== null && nextDuration !== undefined) {
        nextEndDate = localDateStringToDateOnly(
          addDaysToLocalDate(startStr, nextDuration - 1),
        );
      }

      updatedSchedule = await tx.medicineSchedule.create({
        data: {
          medicineId: medicine.id,
          times: input.times
            ? normalizeTimes(input.times)
            : (currentSchedule?.times ?? ["08:00"]),
          daysOfWeek: rule.daysOfWeek,
          recurrenceType: rule.recurrenceType,
          startDate: localDateStringToDateOnly(startStr),
          endDate: nextEndDate,
          durationDays: nextDuration,
          isActive: true,
        },
      });

      await generateDosesForScheduleTx(tx, {
        person: medicine.person,
        medicine: updatedMedicine,
        schedule: updatedSchedule,
        fromDate: now,
        lookaheadDays: 14,
      });
    }

    await recordAuditLog({
      actorUserId,
      actorType: "MCP_SERVICE",
      personId: medicine.personId,
      entityType: "Medicine",
      entityId: medicine.id,
      action: "MCP_MEDICINE_UPDATED",
      metadata: { scheduleUpdated: Boolean(updatedSchedule) },
      tx,
    });

    return {
      medicine: updatedMedicine,
      schedule: updatedSchedule,
    };
  });
}

/**
 * MCP Tool: add_appointment
 */
export async function mcpAddAppointment(actorUserId: string, rawInput: unknown) {
  const input = parseMcpInput(mcpAddAppointmentSchema, rawInput);
  const { person } = await assertPersonAccess(
    actorUserId,
    input.person,
    "MANAGE_MEDICINES",
  );

  return prisma.$transaction(async (tx) => {
    const appointment = await tx.appointment.create({
      data: {
        personId: person.id,
        createdByUserId: actorUserId,
        title: input.title,
        doctorName: input.doctorName ?? null,
        specialty: input.specialty ?? null,
        location: input.location ?? null,
        scheduledAt: new Date(input.scheduledAt),
        timezone: person.timezone,
        notes: input.notes ?? null,
        status: "SCHEDULED",
      },
    });

    await recordAuditLog({
      actorUserId,
      actorType: "MCP_SERVICE",
      personId: person.id,
      entityType: "Appointment",
      entityId: appointment.id,
      action: "MCP_APPOINTMENT_CREATED",
      tx,
    });

    return appointment;
  });
}

/**
 * MCP Tool: log_vitals
 */
export async function mcpLogVitals(actorUserId: string, rawInput: unknown) {
  const input = parseMcpInput(mcpLogVitalsSchema, rawInput);
  const { person } = await assertPersonAccess(
    actorUserId,
    input.person,
    "MANAGE_MEDICINES",
  );

  return prisma.$transaction(async (tx) => {
    const record = await tx.vitalRecord.create({
      data: {
        personId: person.id,
        recordedByUserId: actorUserId,
        type: input.type,
        valueText: input.valueText,
        numericValue: input.numericValue ?? null,
        secondaryValue: input.secondaryValue ?? null,
        unit: input.unit,
        recordedAt: input.recordedAt ? new Date(input.recordedAt) : new Date(),
        timezone: person.timezone,
        notes: input.notes ?? null,
        source: "MCP",
      },
    });

    await recordAuditLog({
      actorUserId,
      actorType: "MCP_SERVICE",
      personId: person.id,
      entityType: "VitalRecord",
      entityId: record.id,
      action: "MCP_VITAL_LOGGED",
      metadata: { type: record.type, unit: record.unit },
      tx,
    });

    return record;
  });
}

/**
 * MCP Tool: get_adherence_report
 */
export async function mcpGetAdherenceReport(
  actorUserId: string,
  rawInput: unknown,
) {
  const input = parseMcpInput(mcpGetAdherenceReportSchema, rawInput);
  const days =
    input.days ?? (input.period === "monthly" ? 30 : 7);

  const report = await getAdherenceReport(input.person, {
    userId: actorUserId,
    from: input.from,
    to: input.to,
    days,
  });

  await recordAuditLog({
    actorUserId,
    actorType: "MCP_SERVICE",
    personId: input.person,
    entityType: "AdherenceReport",
    entityId: input.person,
    action: "MCP_ADHERENCE_REPORT_READ",
    metadata: { period: input.period, days },
  });

  return report;
}

