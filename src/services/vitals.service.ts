import { prisma } from "../config/database.js";
import type { Prisma, VitalType } from "../generated/prisma/client.js";
import { recordAuditLog } from "./audit.service.js";
import { assertPersonAccess } from "./authorization.service.js";

export async function createVitalRecord(
  userId: string,
  personId: string,
  input: {
    type: VitalType;
    valueText: string;
    numericValue?: number | null | undefined;
    secondaryValue?: number | null | undefined;
    unit: string;
    recordedAt?: string | undefined;
    timezone?: string | undefined;
    notes?: string | null | undefined;
  },
) {
  const { person } = await assertPersonAccess(
    userId,
    personId,
    "MANAGE_MEDICINES",
  );

  return prisma.$transaction(async (tx) => {
    const record = await tx.vitalRecord.create({
      data: {
        personId,
        recordedByUserId: userId,
        type: input.type,
        valueText: input.valueText,
        numericValue: input.numericValue ?? null,
        secondaryValue: input.secondaryValue ?? null,
        unit: input.unit,
        recordedAt: input.recordedAt ? new Date(input.recordedAt) : new Date(),
        timezone: input.timezone ?? person.timezone,
        notes: input.notes ?? null,
        source: "MANUAL",
      },
    });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId,
      entityType: "VitalRecord",
      entityId: record.id,
      action: "VITAL_RECORDED",
      metadata: { type: record.type, unit: record.unit },
      tx,
    });

    return record;
  });
}

export async function listVitalRecords(
  userId: string,
  personId: string,
  query: {
    type?: VitalType | undefined;
    from?: string | undefined;
    to?: string | undefined;
    limit: number;
  },
) {
  await assertPersonAccess(userId, personId, "READ");

  const where: Prisma.VitalRecordWhereInput = {
    personId,
    ...(query.type ? { type: query.type } : {}),
    ...(query.from || query.to
      ? {
          recordedAt: {
            ...(query.from ? { gte: new Date(query.from) } : {}),
            ...(query.to ? { lte: new Date(query.to) } : {}),
          },
        }
      : {}),
  };

  return prisma.vitalRecord.findMany({
    where,
    orderBy: { recordedAt: "desc" },
    take: query.limit,
  });
}

