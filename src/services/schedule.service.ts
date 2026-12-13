import { prisma } from "../config/database.js";
import type {
  Medicine,
  MedicineSchedule,
  Person,
  Prisma,
  ScheduleRecurrence,
} from "../generated/prisma/client.js";
import type {
  CreateScheduleInput,
  UpdateScheduleInput,
} from "../schemas/schedule.schema.js";
import {
  addDaysToLocalDate,
  dateOnlyToLocalString,
  getLocalDateString,
  getLocalDayOfWeek,
  localDateStringToDateOnly,
  localDateTimeToUtc,
} from "../utils/timezone.js";
import { recordAuditLog } from "./audit.service.js";
import {
  assertMedicineAccess,
  assertScheduleAccess,
} from "./authorization.service.js";

export interface GeneratedOccurrence {
  scheduledLocalDate: string;
  scheduledLocalTime: string;
  scheduledAt: Date;
  confirmationDeadlineAt: Date;
}

export function resolveAllowedDaysOfWeek(
  recurrenceType: ScheduleRecurrence,
  daysOfWeek: number[],
): Set<number> {
  if (recurrenceType === "DAILY") {
    return new Set([0, 1, 2, 3, 4, 5, 6]);
  }
  if (recurrenceType === "WEEKDAYS") {
    return new Set([1, 2, 3, 4, 5]);
  }
  return new Set(daysOfWeek);
}

export function normalizeTimes(times: string[]): string[] {
  return Array.from(new Set(times)).sort();
}

export function computeEffectiveEndDate(
  startDateStr: string,
  endDate: Date | null,
  durationDays: number | null,
): string | null {
  if (endDate) {
    return dateOnlyToLocalString(endDate);
  }
  if (durationDays && durationDays > 0) {
    return addDaysToLocalDate(startDateStr, durationDays - 1);
  }
  return null;
}

/**
 * Pure deterministic scheduler that produces UTC dose occurrences from a schedule's
 * local calendar rules in the care recipient's IANA timezone.
 */
export function computeScheduleOccurrences(params: {
  times: string[];
  recurrenceType: ScheduleRecurrence;
  daysOfWeek: number[];
  startDate: string;
  endDate: string | null;
  timeZone: string;
  windowStartDate: string;
  windowEndDate: string;
  graceMinutes: number;
}): GeneratedOccurrence[] {
  const effectiveStart =
    params.startDate > params.windowStartDate
      ? params.startDate
      : params.windowStartDate;

  const effectiveEnd =
    params.endDate && params.endDate < params.windowEndDate
      ? params.endDate
      : params.windowEndDate;

  if (effectiveEnd < effectiveStart) {
    return [];
  }

  const allowedDays = resolveAllowedDaysOfWeek(
    params.recurrenceType,
    params.daysOfWeek,
  );
  const sortedTimes = normalizeTimes(params.times);
  const occurrences: GeneratedOccurrence[] = [];

  let cursor = effectiveStart;
  let guard = 0;
  while (cursor <= effectiveEnd && guard < 400) {
    guard += 1;
    const dow = getLocalDayOfWeek(cursor);
    if (allowedDays.has(dow)) {
      for (const localTime of sortedTimes) {
        const scheduledAt = localDateTimeToUtc(
          cursor,
          localTime,
          params.timeZone,
        );
        const confirmationDeadlineAt = new Date(
          scheduledAt.getTime() + params.graceMinutes * 60_000,
        );
        occurrences.push({
          scheduledLocalDate: cursor,
          scheduledLocalTime: localTime,
          scheduledAt,
          confirmationDeadlineAt,
        });
      }
    }
    cursor = addDaysToLocalDate(cursor, 1);
  }

  return occurrences;
}

export async function generateDosesForScheduleTx(
  tx: Prisma.TransactionClient,
  params: {
    person: Person;
    medicine: Medicine;
    schedule: MedicineSchedule;
    fromDate?: Date;
    lookaheadDays?: number;
  },
): Promise<number> {
  const { person, medicine, schedule } = params;
  if (!schedule.isActive || medicine.status !== "ACTIVE" || !medicine.isVerified) {
    return 0;
  }

  const fromDate = params.fromDate ?? new Date();
  const lookaheadDays = params.lookaheadDays ?? 14;
  const windowStartDate = getLocalDateString(fromDate, person.timezone);
  const windowEndDate = addDaysToLocalDate(windowStartDate, lookaheadDays);

  const startDateStr = dateOnlyToLocalString(schedule.startDate);
  const endDateStr = computeEffectiveEndDate(
    startDateStr,
    schedule.endDate,
    schedule.durationDays,
  );

  const graceMinutes =
    schedule.confirmationGraceMinutes ?? person.confirmationGraceMinutes;

  const occurrences = computeScheduleOccurrences({
    times: schedule.times,
    recurrenceType: schedule.recurrenceType,
    daysOfWeek: schedule.daysOfWeek,
    startDate: startDateStr,
    endDate: endDateStr,
    timeZone: person.timezone,
    windowStartDate,
    windowEndDate,
    graceMinutes,
  });

  if (occurrences.length === 0) {
    return 0;
  }

  const result = await tx.doseLog.createMany({
    data: occurrences.map((occ) => ({
      personId: person.id,
      medicineId: medicine.id,
      scheduleId: schedule.id,
      medicineNameSnapshot: medicine.name,
      prescribedDoseSnapshot: medicine.prescribedDose,
      instructionsSnapshot: medicine.instructions,
      timezoneSnapshot: person.timezone,
      scheduledLocalDate: occ.scheduledLocalDate,
      scheduledLocalTime: occ.scheduledLocalTime,
      scheduledAt: occ.scheduledAt,
      confirmationDeadlineAt: occ.confirmationDeadlineAt,
      status: "UPCOMING",
    })),
    skipDuplicates: true,
  });

  return result.count;
}

export async function ensureUpcomingDosesForPerson(
  personId: string,
  lookaheadDays = 14,
): Promise<number> {
  const person = await prisma.person.findUnique({ where: { id: personId } });
  if (!person || person.archivedAt !== null) {
    return 0;
  }

  const medicines = await prisma.medicine.findMany({
    where: {
      personId,
      status: "ACTIVE",
      isVerified: true,
    },
    include: {
      schedules: { where: { isActive: true } },
    },
  });

  let createdCount = 0;
  await prisma.$transaction(async (tx) => {
    for (const medicine of medicines) {
      for (const schedule of medicine.schedules) {
        createdCount += await generateDosesForScheduleTx(tx, {
          person,
          medicine,
          schedule,
          lookaheadDays,
        });
      }
    }
  });

  return createdCount;
}

export async function createSchedule(
  userId: string,
  medicineId: string,
  input: CreateScheduleInput,
) {
  const { medicine } = await assertMedicineAccess(
    userId,
    medicineId,
    "MANAGE_MEDICINES",
  );

  const normalizedTimes = normalizeTimes(input.times);
  const startDate = localDateStringToDateOnly(input.startDate);
  const endDate = input.endDate
    ? localDateStringToDateOnly(input.endDate)
    : input.durationDays
      ? localDateStringToDateOnly(
          addDaysToLocalDate(input.startDate, input.durationDays - 1),
        )
      : null;

  return prisma.$transaction(async (tx) => {
    const schedule = await tx.medicineSchedule.create({
      data: {
        medicineId,
        times: normalizedTimes,
        daysOfWeek: Array.from(new Set(input.daysOfWeek)).sort(),
        recurrenceType: input.recurrenceType,
        startDate,
        endDate,
        durationDays: input.durationDays ?? null,
        confirmationGraceMinutes: input.confirmationGraceMinutes ?? null,
        isActive: true,
      },
    });

    const generatedDoses = await generateDosesForScheduleTx(tx, {
      person: medicine.person,
      medicine,
      schedule,
      lookaheadDays: 14,
    });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId: medicine.personId,
      entityType: "MedicineSchedule",
      entityId: schedule.id,
      action: "SCHEDULE_CREATED",
      metadata: {
        medicineId,
        recurrenceType: schedule.recurrenceType,
        generatedDoses,
      },
      tx,
    });

    return { schedule, generatedDoses };
  });
}

export async function listSchedules(userId: string, medicineId: string) {
  await assertMedicineAccess(userId, medicineId, "READ");

  return prisma.medicineSchedule.findMany({
    where: { medicineId },
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
  });
}

export async function updateSchedule(
  userId: string,
  scheduleId: string,
  input: UpdateScheduleInput,
) {
  const { schedule: existing } = await assertScheduleAccess(
    userId,
    scheduleId,
    "MANAGE_MEDICINES",
  );
  const now = new Date();

  const nextTimes = input.times
    ? normalizeTimes(input.times)
    : existing.times;
  const nextRecurrence = input.recurrenceType ?? existing.recurrenceType;
  const nextDays = input.daysOfWeek
    ? Array.from(new Set(input.daysOfWeek)).sort()
    : existing.daysOfWeek;
  const nextStartStr =
    input.startDate ?? dateOnlyToLocalString(existing.startDate);
  const nextDuration =
    input.durationDays !== undefined
      ? input.durationDays
      : existing.durationDays;

  let nextEndDate: Date | null = existing.endDate;
  if (input.endDate !== undefined) {
    nextEndDate = input.endDate ? localDateStringToDateOnly(input.endDate) : null;
  } else if (input.durationDays !== undefined && input.durationDays !== null) {
    nextEndDate = localDateStringToDateOnly(
      addDaysToLocalDate(nextStartStr, input.durationDays - 1),
    );
  }

  return prisma.$transaction(async (tx) => {
    // Supersede the existing schedule while keeping it intact for historical DoseLog references.
    await tx.medicineSchedule.update({
      where: { id: scheduleId },
      data: {
        isActive: false,
        supersededAt: now,
      },
    });

    // Cancel only future UPCOMING doses on the superseded schedule.
    await tx.doseLog.updateMany({
      where: {
        scheduleId,
        status: "UPCOMING",
        scheduledAt: { gt: now },
      },
      data: { status: "CANCELLED" },
    });

    const newSchedule = await tx.medicineSchedule.create({
      data: {
        medicineId: existing.medicineId,
        times: nextTimes,
        daysOfWeek: nextDays,
        recurrenceType: nextRecurrence,
        startDate: localDateStringToDateOnly(nextStartStr),
        endDate: nextEndDate,
        durationDays: nextDuration ?? null,
        confirmationGraceMinutes:
          input.confirmationGraceMinutes !== undefined
            ? input.confirmationGraceMinutes
            : existing.confirmationGraceMinutes,
        isActive: true,
      },
    });

    const generatedDoses = await generateDosesForScheduleTx(tx, {
      person: existing.medicine.person,
      medicine: existing.medicine,
      schedule: newSchedule,
      fromDate: now,
      lookaheadDays: 14,
    });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId: existing.medicine.personId,
      entityType: "MedicineSchedule",
      entityId: newSchedule.id,
      action: "SCHEDULE_UPDATED_SUPERSEDED",
      metadata: {
        previousScheduleId: scheduleId,
        generatedDoses,
      },
      tx,
    });

    return { schedule: newSchedule, supersededScheduleId: scheduleId, generatedDoses };
  });
}

export async function deleteSchedule(userId: string, scheduleId: string) {
  const { schedule } = await assertScheduleAccess(
    userId,
    scheduleId,
    "MANAGE_MEDICINES",
  );
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const deactivated = await tx.medicineSchedule.update({
      where: { id: scheduleId },
      data: {
        isActive: false,
        supersededAt: now,
      },
    });

    await tx.doseLog.updateMany({
      where: {
        scheduleId,
        status: "UPCOMING",
        scheduledAt: { gt: now },
      },
      data: { status: "CANCELLED" },
    });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId: schedule.medicine.personId,
      entityType: "MedicineSchedule",
      entityId: scheduleId,
      action: "SCHEDULE_DEACTIVATED",
      tx,
    });

    return deactivated;
  });
}

