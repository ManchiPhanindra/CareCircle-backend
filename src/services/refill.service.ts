import { prisma } from "../config/database.js";
import { recordAuditLog } from "./audit.service.js";
import {
  assertMedicineAccess,
  assertPersonAccess,
  assertRefillAccess,
} from "./authorization.service.js";

export async function createRefillTracking(
  userId: string,
  medicineId: string,
  input: {
    quantityRemaining: number;
    unit: string;
    lowStockThreshold: number;
    prescriptionRefillsLeft?: number | null | undefined;
    lastRefilledAt?: string | null | undefined;
    nextRefillDueAt?: string | null | undefined;
    notes?: string | null | undefined;
  },
) {
  const { medicine } = await assertMedicineAccess(
    userId,
    medicineId,
    "MANAGE_MEDICINES",
  );

  return prisma.$transaction(async (tx) => {
    const refill = await tx.refillTracking.create({
      data: {
        medicineId,
        personId: medicine.personId,
        quantityRemaining: input.quantityRemaining,
        unit: input.unit,
        lowStockThreshold: input.lowStockThreshold,
        prescriptionRefillsLeft: input.prescriptionRefillsLeft ?? null,
        lastRefilledAt: input.lastRefilledAt
          ? new Date(input.lastRefilledAt)
          : null,
        nextRefillDueAt: input.nextRefillDueAt
          ? new Date(input.nextRefillDueAt)
          : null,
        notes: input.notes ?? null,
      },
    });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId: medicine.personId,
      entityType: "RefillTracking",
      entityId: refill.id,
      action: "REFILL_TRACKING_CREATED",
      metadata: {
        medicineId,
        quantityRemaining: refill.quantityRemaining,
        lowStockThreshold: refill.lowStockThreshold,
      },
      tx,
    });

    return refill;
  });
}

export async function listPersonRefills(userId: string, personId: string) {
  await assertPersonAccess(userId, personId, "READ");

  const refills = await prisma.refillTracking.findMany({
    where: { personId },
    include: {
      medicine: {
        select: {
          id: true,
          name: true,
          prescribedDose: true,
          status: true,
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  return refills.map((r) => ({
    ...r,
    isLowStock: r.quantityRemaining <= r.lowStockThreshold,
  }));
}

export async function updateRefillTracking(
  userId: string,
  refillId: string,
  input: {
    quantityRemaining?: number | undefined;
    unit?: string | undefined;
    lowStockThreshold?: number | undefined;
    prescriptionRefillsLeft?: number | null | undefined;
    lastRefilledAt?: string | null | undefined;
    nextRefillDueAt?: string | null | undefined;
    notes?: string | null | undefined;
  },
) {
  const { refill } = await assertRefillAccess(
    userId,
    refillId,
    "MANAGE_MEDICINES",
  );

  return prisma.$transaction(async (tx) => {
    const isRestocked =
      input.quantityRemaining !== undefined &&
      input.quantityRemaining >
        (input.lowStockThreshold ?? refill.lowStockThreshold);

    const updated = await tx.refillTracking.update({
      where: { id: refillId },
      data: {
        ...(input.quantityRemaining !== undefined
          ? { quantityRemaining: input.quantityRemaining }
          : {}),
        ...(input.unit !== undefined ? { unit: input.unit } : {}),
        ...(input.lowStockThreshold !== undefined
          ? { lowStockThreshold: input.lowStockThreshold }
          : {}),
        ...(input.prescriptionRefillsLeft !== undefined
          ? { prescriptionRefillsLeft: input.prescriptionRefillsLeft }
          : {}),
        ...(input.lastRefilledAt !== undefined
          ? {
              lastRefilledAt: input.lastRefilledAt
                ? new Date(input.lastRefilledAt)
                : null,
            }
          : {}),
        ...(input.nextRefillDueAt !== undefined
          ? {
              nextRefillDueAt: input.nextRefillDueAt
                ? new Date(input.nextRefillDueAt)
                : null,
            }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(isRestocked ? { lowStockAlertSentAt: null } : {}),
      },
    });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId: refill.personId,
      entityType: "RefillTracking",
      entityId: refillId,
      action: "REFILL_TRACKING_UPDATED",
      metadata: { quantityRemaining: updated.quantityRemaining },
      tx,
    });

    return {
      ...updated,
      isLowStock: updated.quantityRemaining <= updated.lowStockThreshold,
    };
  });
}

