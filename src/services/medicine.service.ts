import { prisma } from "../config/database.js";
import type {
  CreateMedicineInput,
  UpdateMedicineInput,
} from "../schemas/medicine.schema.js";
import { recordAuditLog } from "./audit.service.js";
import {
  assertMedicineAccess,
  assertPersonAccess,
} from "./authorization.service.js";
import { generateDosesForScheduleTx } from "./schedule.service.js";

export async function createMedicine(
  userId: string,
  personId: string,
  input: CreateMedicineInput,
) {
  await assertPersonAccess(userId, personId, "MANAGE_MEDICINES");
  const now = new Date();
  const isDraft = input.status === "DRAFT";
  const isVerified = input.isVerified ?? !isDraft;

  return prisma.$transaction(async (tx) => {
    // Store prescribedDose and instructions verbatim as entered or human-confirmed.
    const medicine = await tx.medicine.create({
      data: {
        personId,
        createdByUserId: userId,
        name: input.name,
        prescribedDose: input.prescribedDose,
        instructions: input.instructions ?? null,
        form: input.form ?? null,
        status: input.status,
        isVerified,
        verifiedAt: isVerified ? now : null,
        verifiedByUserId: isVerified ? userId : null,
        source: "MANUAL",
      },
    });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId,
      entityType: "Medicine",
      entityId: medicine.id,
      action: "MEDICINE_CREATED",
      metadata: { status: medicine.status, isVerified: medicine.isVerified },
      tx,
    });

    return medicine;
  });
}

export async function listMedicines(userId: string, personId: string) {
  await assertPersonAccess(userId, personId, "READ");

  return prisma.medicine.findMany({
    where: { personId },
    include: {
      schedules: {
        where: { isActive: true },
        orderBy: { createdAt: "desc" },
      },
      refillTrackings: {
        orderBy: { updatedAt: "desc" },
        take: 1,
      },
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });
}

export async function getMedicineById(userId: string, medicineId: string) {
  await assertMedicineAccess(userId, medicineId, "READ");

  return prisma.medicine.findUnique({
    where: { id: medicineId },
    include: {
      schedules: { orderBy: [{ isActive: "desc" }, { createdAt: "desc" }] },
      refillTrackings: { orderBy: { updatedAt: "desc" } },
    },
  });
}

export async function updateMedicine(
  userId: string,
  medicineId: string,
  input: UpdateMedicineInput,
) {
  const { medicine } = await assertMedicineAccess(
    userId,
    medicineId,
    "MANAGE_MEDICINES",
  );
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const nextStatus = input.status ?? medicine.status;
    const nextVerified =
      input.isVerified !== undefined
        ? input.isVerified
        : nextStatus === "ACTIVE" && !medicine.isVerified
          ? true
          : medicine.isVerified;

    const isStopping =
      nextStatus === "DISCONTINUED" ||
      nextStatus === "CANCELLED" ||
      nextStatus === "PAUSED";

    const updated = await tx.medicine.update({
      where: { id: medicineId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.prescribedDose !== undefined
          ? { prescribedDose: input.prescribedDose }
          : {}),
        ...(input.instructions !== undefined
          ? { instructions: input.instructions }
          : {}),
        ...(input.form !== undefined ? { form: input.form } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        isVerified: nextVerified,
        verifiedAt:
          nextVerified && !medicine.verifiedAt ? now : medicine.verifiedAt,
        verifiedByUserId:
          nextVerified && !medicine.verifiedByUserId
            ? userId
            : medicine.verifiedByUserId,
        discontinuedAt:
          nextStatus === "DISCONTINUED" || nextStatus === "CANCELLED"
            ? medicine.discontinuedAt ?? now
            : nextStatus === "ACTIVE"
              ? null
              : medicine.discontinuedAt,
      },
    });

    if (isStopping) {
      // Cancel only future UPCOMING doses; historical TAKEN/SKIPPED/MISSED/UNCONFIRMED logs stay intact.
      await tx.doseLog.updateMany({
        where: {
          medicineId,
          status: "UPCOMING",
          scheduledAt: { gt: now },
        },
        data: { status: "CANCELLED" },
      });
    } else if (updated.status === "ACTIVE" && updated.isVerified) {
      // When a DRAFT/PAUSED medicine is verified/activated, generate upcoming doses for active schedules.
      const activeSchedules = await tx.medicineSchedule.findMany({
        where: { medicineId, isActive: true },
      });
      for (const schedule of activeSchedules) {
        await generateDosesForScheduleTx(tx, {
          person: medicine.person,
          medicine: updated,
          schedule,
          fromDate: now,
          lookaheadDays: 14,
        });
      }
    }

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId: medicine.personId,
      entityType: "Medicine",
      entityId: medicineId,
      action: "MEDICINE_UPDATED",
      metadata: {
        previousStatus: medicine.status,
        nextStatus: updated.status,
        isVerified: updated.isVerified,
      },
      tx,
    });

    return updated;
  });
}

export async function deleteMedicine(userId: string, medicineId: string) {
  const { medicine } = await assertMedicineAccess(
    userId,
    medicineId,
    "MANAGE_MEDICINES",
  );
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.medicine.update({
      where: { id: medicineId },
      data: {
        status: "CANCELLED",
        discontinuedAt: medicine.discontinuedAt ?? now,
      },
    });

    await tx.medicineSchedule.updateMany({
      where: { medicineId, isActive: true },
      data: { isActive: false, supersededAt: now },
    });

    await tx.doseLog.updateMany({
      where: {
        medicineId,
        status: "UPCOMING",
        scheduledAt: { gt: now },
      },
      data: { status: "CANCELLED" },
    });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId: medicine.personId,
      entityType: "Medicine",
      entityId: medicineId,
      action: "MEDICINE_CANCELLED",
      tx,
    });

    return cancelled;
  });
}

