import crypto from "node:crypto";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { hashParentToken } from "../middleware/auth.middleware.js";
import { NotFoundError } from "../utils/errors.js";
import { recordAuditLog } from "./audit.service.js";
import { assertPersonAccess } from "./authorization.service.js";
import { confirmDose, getTodayDoses, skipDose } from "./dose.service.js";

export async function createParentAccessToken(
  userId: string,
  personId: string,
  input: {
    label?: string | null | undefined;
    expiresInHours: number;
    scopes: string[];
  },
) {
  await assertPersonAccess(userId, personId, "MANAGE_CONTACTS");

  // 32 random bytes = 256 bits of entropy; only the SHA-256 hash is stored in DB.
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashParentToken(rawToken);
  const expiresAt = new Date(Date.now() + input.expiresInHours * 3600_000);

  return prisma.$transaction(async (tx) => {
    const tokenRecord = await tx.parentAccessToken.create({
      data: {
        personId,
        createdByUserId: userId,
        label: input.label ?? null,
        tokenHash,
        scopes: Array.from(new Set(input.scopes)),
        expiresAt,
      },
    });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId,
      entityType: "ParentAccessToken",
      entityId: tokenRecord.id,
      action: "PARENT_ACCESS_TOKEN_CREATED",
      metadata: {
        scopes: tokenRecord.scopes,
        expiresAt: tokenRecord.expiresAt.toISOString(),
      },
      tx,
    });

    return {
      tokenId: tokenRecord.id,
      token: rawToken,
      parentUrl: `${env.APP_BASE_URL}/parent/${rawToken}`,
      personId,
      scopes: tokenRecord.scopes,
      expiresAt: tokenRecord.expiresAt,
      label: tokenRecord.label,
    };
  });
}

export async function revokeParentAccessToken(
  userId: string,
  personId: string,
  tokenId: string,
) {
  await assertPersonAccess(userId, personId, "MANAGE_CONTACTS");

  const existing = await prisma.parentAccessToken.findFirst({
    where: { id: tokenId, personId },
  });
  if (!existing) {
    throw new NotFoundError("Parent access token not found");
  }

  return prisma.$transaction(async (tx) => {
    const revoked = await tx.parentAccessToken.update({
      where: { id: tokenId },
      data: { revokedAt: existing.revokedAt ?? new Date() },
      select: {
        id: true,
        personId: true,
        label: true,
        revokedAt: true,
        expiresAt: true,
      },
    });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId,
      entityType: "ParentAccessToken",
      entityId: tokenId,
      action: "PARENT_ACCESS_TOKEN_REVOKED",
      tx,
    });

    return revoked;
  });
}

/**
 * Returns strictly scoped parent-facing overview without exposing other family members,
 * contact emails/phones, or internal audit logs.
 */
export async function getParentOverview(personId: string, scopes: string[]) {
  const person = await prisma.person.findUnique({
    where: { id: personId },
    select: {
      id: true,
      fullName: true,
      preferredName: true,
      timezone: true,
      archivedAt: true,
    },
  });

  if (!person || person.archivedAt !== null) {
    throw new NotFoundError("Care recipient not found");
  }

  const medicines = await prisma.medicine.findMany({
    where: {
      personId,
      status: "ACTIVE",
      isVerified: true,
    },
    select: {
      id: true,
      name: true,
      prescribedDose: true,
      instructions: true,
      form: true,
    },
    orderBy: { name: "asc" },
  });

  const today = await getTodayDoses(personId);

  return {
    person: {
      id: person.id,
      displayName: person.preferredName ?? person.fullName,
      timezone: person.timezone,
    },
    permittedActions: scopes,
    medicines,
    today,
  };
}

export async function parentConfirmDose(
  personId: string,
  tokenId: string,
  doseId: string,
  body: { note?: string | null | undefined; confirmedAt?: string | undefined },
) {
  const dose = await prisma.doseLog.findUnique({ where: { id: doseId } });
  if (!dose || dose.personId !== personId) {
    throw new NotFoundError("Scheduled dose not found for this care recipient");
  }

  return confirmDose(
    doseId,
    { type: "PARENT_TOKEN", actorId: tokenId },
    body,
  );
}

export async function parentSkipDose(
  personId: string,
  tokenId: string,
  doseId: string,
  body: { note?: string | null | undefined },
) {
  const dose = await prisma.doseLog.findUnique({ where: { id: doseId } });
  if (!dose || dose.personId !== personId) {
    throw new NotFoundError("Scheduled dose not found for this care recipient");
  }

  return skipDose(
    doseId,
    { type: "PARENT_TOKEN", actorId: tokenId },
    body,
  );
}

