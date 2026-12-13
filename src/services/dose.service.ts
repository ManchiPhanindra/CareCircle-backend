import { prisma } from "../config/database.js";
import type { DoseStatus, Prisma } from "../generated/prisma/client.js";
import { ConflictError } from "../utils/errors.js";
import { getLocalDateString, getLocalDayUtcRange } from "../utils/timezone.js";
import { recordAuditLog } from "./audit.service.js";
import {
  assertDoseAccess,
  assertPersonAccess,
} from "./authorization.service.js";
import { ensureUpcomingDosesForPerson } from "./schedule.service.js";

export interface DoseActor {
  type: "FAMILY_USER" | "PARENT_TOKEN";
  actorId: string;
  userId?: string;
}

export async function getTodayDoses(personId: string, userId?: string) {
  let timeZone = "UTC";
  if (userId) {
    const { person } = await assertPersonAccess(userId, personId, "READ");
    timeZone = person.timezone;
  } else {
    const person = await prisma.person.findUnique({ where: { id: personId } });
    if (person) {
      timeZone = person.timezone;
    }
  }

  await ensureUpcomingDosesForPerson(personId, 7);

  const todayLocal = getLocalDateString(new Date(), timeZone);
  const { startUtc, endUtc } = getLocalDayUtcRange(todayLocal, timeZone);

  const doses = await prisma.doseLog.findMany({
    where: {
      personId,
      scheduledAt: {
        gte: startUtc,
        lte: endUtc,
      },
      status: { not: "CANCELLED" },
    },
    orderBy: { scheduledAt: "asc" },
  });

  return {
    date: todayLocal,
    timezone: timeZone,
    doses,
  };
}

export async function listDoses(
  userId: string,
  personId: string,
  filters: {
    status?: DoseStatus | undefined;
    from?: string | undefined;
    to?: string | undefined;
    date?: string | undefined;
    medicineId?: string | undefined;
    limit: number;
    offset: number;
  },
) {
  const { person } = await assertPersonAccess(userId, personId, "READ");

  const where: Prisma.DoseLogWhereInput = { personId };
  if (filters.status) {
    where.status = filters.status;
  }
  if (filters.medicineId) {
    where.medicineId = filters.medicineId;
  }

  if (filters.date) {
    const { startUtc, endUtc } = getLocalDayUtcRange(
      filters.date,
      person.timezone,
    );
    where.scheduledAt = { gte: startUtc, lte: endUtc };
  } else if (filters.from || filters.to) {
    where.scheduledAt = {
      ...(filters.from ? { gte: new Date(filters.from) } : {}),
      ...(filters.to ? { lte: new Date(filters.to) } : {}),
    };
  }

  const [items, total] = await Promise.all([
    prisma.doseLog.findMany({
      where,
      orderBy: { scheduledAt: "asc" },
      take: filters.limit,
      skip: filters.offset,
    }),
    prisma.doseLog.count({ where }),
  ]);

  return { items, total, limit: filters.limit, offset: filters.offset };
}

export async function getDoseById(userId: string, doseId: string) {
  await assertDoseAccess(userId, doseId, "READ");
  return prisma.doseLog.findUnique({
    where: { id: doseId },
    include: {
      medicine: {
        select: { id: true, name: true, prescribedDose: true, status: true },
      },
    },
  });
}

export async function getDoseHistory(
  userId: string,
  personId: string,
  filters: {
    from?: string | undefined;
    to?: string | undefined;
    medicineId?: string | undefined;
    limit: number;
    offset: number;
  },
) {
  await assertPersonAccess(userId, personId, "READ");
  const now = new Date();

  const where: Prisma.DoseLogWhereInput = {
    personId,
    OR: [
      { status: { in: ["TAKEN", "SKIPPED", "MISSED", "UNCONFIRMED", "CANCELLED"] } },
      { scheduledAt: { lte: now } },
    ],
    ...(filters.medicineId ? { medicineId: filters.medicineId } : {}),
    ...(filters.from || filters.to
      ? {
          scheduledAt: {
            ...(filters.from ? { gte: new Date(filters.from) } : {}),
            ...(filters.to ? { lte: new Date(filters.to) } : {}),
          },
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.doseLog.findMany({
      where,
      orderBy: { scheduledAt: "desc" },
      take: filters.limit,
      skip: filters.offset,
    }),
    prisma.doseLog.count({ where }),
  ]);

  return { items, total, limit: filters.limit, offset: filters.offset };
}

export async function confirmDose(
  doseId: string,
  actor: DoseActor,
  body: { note?: string | null | undefined; confirmedAt?: string | undefined },
) {
  const existing =
    actor.type === "FAMILY_USER" && actor.userId
      ? (await assertDoseAccess(actor.userId, doseId, "MANAGE_MEDICINES")).dose
      : await prisma.doseLog.findUniqueOrThrow({ where: { id: doseId } });

  if (existing.status === "CANCELLED") {
    throw new ConflictError("Cancelled doses cannot be confirmed");
  }

  if (existing.status === "SKIPPED") {
    throw new ConflictError("Skipped doses cannot be marked as taken");
  }

  if (existing.status === "TAKEN") {
    return existing;
  }

  const confirmedAt = body.confirmedAt ? new Date(body.confirmedAt) : new Date();

  return prisma.$transaction(async (tx) => {
    const updated = await tx.doseLog.update({
      where: { id: doseId },
      data: {
        status: "TAKEN",
        confirmedAt,
        confirmedByType: actor.type,
        confirmedById: actor.actorId,
        ...(body.note !== undefined ? { note: body.note } : {}),
      },
    });

    await recordAuditLog({
      ...(actor.userId ? { actorUserId: actor.userId } : {}),
      actorType: actor.type === "PARENT_TOKEN" ? "PARENT_TOKEN" : "USER",
      actorIdentifier: actor.actorId,
      personId: existing.personId,
      entityType: "DoseLog",
      entityId: doseId,
      action: "DOSE_CONFIRMED",
      metadata: {
        previousStatus: existing.status,
        confirmedAt: confirmedAt.toISOString(),
      },
      tx,
    });

    return updated;
  });
}

export async function skipDose(
  doseId: string,
  actor: DoseActor,
  body: { note?: string | null | undefined },
) {
  const existing =
    actor.type === "FAMILY_USER" && actor.userId
      ? (await assertDoseAccess(actor.userId, doseId, "MANAGE_MEDICINES")).dose
      : await prisma.doseLog.findUniqueOrThrow({ where: { id: doseId } });

  if (existing.status === "CANCELLED") {
    throw new ConflictError("Cancelled doses cannot be skipped");
  }

  if (existing.status === "TAKEN") {
    throw new ConflictError("Already confirmed doses cannot be skipped");
  }

  if (existing.status === "SKIPPED") {
    return existing;
  }

  const skippedAt = new Date();

  return prisma.$transaction(async (tx) => {
    const updated = await tx.doseLog.update({
      where: { id: doseId },
      data: {
        status: "SKIPPED",
        skippedAt,
        confirmedByType: actor.type,
        confirmedById: actor.actorId,
        ...(body.note !== undefined ? { note: body.note } : {}),
      },
    });

    await recordAuditLog({
      ...(actor.userId ? { actorUserId: actor.userId } : {}),
      actorType: actor.type === "PARENT_TOKEN" ? "PARENT_TOKEN" : "USER",
      actorIdentifier: actor.actorId,
      personId: existing.personId,
      entityType: "DoseLog",
      entityId: doseId,
      action: "DOSE_SKIPPED",
      metadata: { previousStatus: existing.status },
      tx,
    });

    return updated;
  });
}

/**
 * Transitions UPCOMING doses whose confirmation deadline has passed into UNCONFIRMED.
 * Preserves the distinction between missed confirmation (UNCONFIRMED) and explicitly
 * skipped or prolonged missed doses (SKIPPED / MISSED).
 */
export async function detectUnconfirmedDoses(now = new Date()) {
  const overdue = await prisma.doseLog.findMany({
    where: {
      status: "UPCOMING",
      confirmationDeadlineAt: { lte: now },
    },
    include: {
      person: true,
    },
  });

  if (overdue.length === 0) {
    return [];
  }

  const ids = overdue.map((d) => d.id);
  await prisma.doseLog.updateMany({
    where: {
      id: { in: ids },
      status: "UPCOMING",
    },
    data: {
      status: "UNCONFIRMED",
      missedDetectedAt: now,
    },
  });

  return overdue;
}

/**
 * Escalates prolonged UNCONFIRMED doses (e.g. > 24 hours past deadline) to MISSED.
 */
export async function escalateProlongedUnconfirmedToMissed(
  hoursAfterDeadline = 24,
  now = new Date(),
): Promise<number> {
  const cutoff = new Date(now.getTime() - hoursAfterDeadline * 3600_000);
  const result = await prisma.doseLog.updateMany({
    where: {
      status: "UNCONFIRMED",
      confirmationDeadlineAt: { lte: cutoff },
    },
    data: {
      status: "MISSED",
    },
  });
  return result.count;
}

