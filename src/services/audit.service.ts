import type { Request } from "express";
import { prisma } from "../config/database.js";
import type { AuditActorType, Prisma } from "../generated/prisma/client.js";

export interface RecordAuditParams {
  actorUserId?: string;
  actorType?: AuditActorType;
  actorIdentifier?: string;
  personId?: string;
  entityType: string;
  entityId: string;
  action: string;
  metadata?: Prisma.InputJsonValue;
  req?: Request;
  tx?: Prisma.TransactionClient;
}

export async function recordAuditLog(params: RecordAuditParams): Promise<void> {
  const client = params.tx ?? prisma;
  await client.auditLog.create({
    data: {
      actorUserId: params.actorUserId ?? null,
      actorType: params.actorType ?? "USER",
      actorIdentifier: params.actorIdentifier ?? null,
      personId: params.personId ?? null,
      entityType: params.entityType,
      entityId: params.entityId,
      action: params.action,
      ...(params.metadata !== undefined ? { metadata: params.metadata } : {}),
      ipAddress: params.req?.ip ?? null,
      userAgent: params.req?.get("user-agent")?.slice(0, 255) ?? null,
      requestId: params.req?.requestId ?? null,
    },
  });
}

