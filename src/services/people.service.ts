import { prisma } from "../config/database.js";
import type { CreatePersonInput, UpdatePersonInput } from "../schemas/people.schema.js";
import { localDateStringToDateOnly } from "../utils/timezone.js";
import { recordAuditLog } from "./audit.service.js";
import { assertPersonAccess } from "./authorization.service.js";

export async function createPerson(userId: string, input: CreatePersonInput) {
  return prisma.$transaction(async (tx) => {
    const person = await tx.person.create({
      data: {
        ownerId: userId,
        fullName: input.fullName,
        preferredName: input.preferredName ?? null,
        relationship: input.relationship ?? null,
        dateOfBirth: input.dateOfBirth
          ? localDateStringToDateOnly(input.dateOfBirth)
          : null,
        timezone: input.timezone,
        confirmationGraceMinutes: input.confirmationGraceMinutes,
        notes: input.notes ?? null,
      },
    });

    await tx.familyMembership.create({
      data: {
        personId: person.id,
        userId,
        role: "OWNER",
        canManageMedicines: true,
        canManageContacts: true,
        canReceiveAlerts: true,
      },
    });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId: person.id,
      entityType: "Person",
      entityId: person.id,
      action: "PERSON_CREATED",
      metadata: { timezone: person.timezone },
      tx,
    });

    return person;
  });
}

export async function listPeople(userId: string) {
  return prisma.person.findMany({
    where: {
      archivedAt: null,
      OR: [
        { ownerId: userId },
        { memberships: { some: { userId } } },
      ],
    },
    include: {
      memberships: {
        where: { userId },
        select: { role: true, canManageMedicines: true, canManageContacts: true },
      },
      _count: {
        select: {
          medicines: { where: { status: "ACTIVE" } },
          contacts: true,
          appointments: { where: { status: "SCHEDULED" } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function getPersonById(userId: string, personId: string) {
  const { role, isOwner } = await assertPersonAccess(userId, personId, "READ");

  const person = await prisma.person.findUnique({
    where: { id: personId },
    include: {
      contacts: { orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] },
      medicines: {
        where: { status: { in: ["DRAFT", "ACTIVE", "PAUSED"] } },
        include: {
          schedules: { where: { isActive: true } },
          refillTrackings: true,
        },
        orderBy: { createdAt: "desc" },
      },
      auditLogs: {
        take: 15,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          actorType: true,
          entityType: true,
          entityId: true,
          action: true,
          createdAt: true,
        },
      },
    },
  });

  return {
    ...person,
    access: { role, isOwner },
  };
}

export async function updatePerson(
  userId: string,
  personId: string,
  input: UpdatePersonInput,
) {
  await assertPersonAccess(userId, personId, "MANAGE_MEDICINES");

  return prisma.$transaction(async (tx) => {
    const updated = await tx.person.update({
      where: { id: personId },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.preferredName !== undefined
          ? { preferredName: input.preferredName }
          : {}),
        ...(input.relationship !== undefined
          ? { relationship: input.relationship }
          : {}),
        ...(input.dateOfBirth !== undefined
          ? {
              dateOfBirth: input.dateOfBirth
                ? localDateStringToDateOnly(input.dateOfBirth)
                : null,
            }
          : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.confirmationGraceMinutes !== undefined
          ? { confirmationGraceMinutes: input.confirmationGraceMinutes }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
    });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId,
      entityType: "Person",
      entityId: personId,
      action: "PERSON_UPDATED",
      metadata: { updatedFields: Object.keys(input) },
      tx,
    });

    return updated;
  });
}

export async function archivePerson(userId: string, personId: string) {
  await assertPersonAccess(userId, personId, "OWNER");
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const archived = await tx.person.update({
      where: { id: personId },
      data: { archivedAt: now },
    });

    await tx.doseLog.updateMany({
      where: {
        personId,
        status: "UPCOMING",
        scheduledAt: { gt: now },
      },
      data: { status: "CANCELLED" },
    });

    await tx.parentAccessToken.updateMany({
      where: { personId, revokedAt: null },
      data: { revokedAt: now },
    });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId,
      entityType: "Person",
      entityId: personId,
      action: "PERSON_ARCHIVED",
      tx,
    });

    return archived;
  });
}

