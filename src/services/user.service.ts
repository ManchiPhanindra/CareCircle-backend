import { prisma } from "../config/database.js";
import type { UpdateUserProfileInput } from "../schemas/user.schema.js";
import { NotFoundError } from "../utils/errors.js";
import { recordAuditLog } from "./audit.service.js";

export async function getUserMe(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      _count: {
        select: {
          ownedPeople: { where: { archivedAt: null } },
          memberships: true,
        },
      },
    },
  });

  if (!user) {
    throw new NotFoundError("User not found");
  }

  return user;
}

export async function getUserProfile(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      clerkUserId: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      timezone: true,
      emailNotificationsEnabled: true,
      missedDoseAlertsEnabled: true,
      refillAlertsEnabled: true,
      appointmentAlertsEnabled: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!user) {
    throw new NotFoundError("User profile not found");
  }

  return user;
}

export async function updateUserProfile(
  userId: string,
  input: UpdateUserProfileInput,
) {
  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) {
    throw new NotFoundError("User profile not found");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: userId },
      data: {
        ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
        ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.emailNotificationsEnabled !== undefined
          ? { emailNotificationsEnabled: input.emailNotificationsEnabled }
          : {}),
        ...(input.missedDoseAlertsEnabled !== undefined
          ? { missedDoseAlertsEnabled: input.missedDoseAlertsEnabled }
          : {}),
        ...(input.refillAlertsEnabled !== undefined
          ? { refillAlertsEnabled: input.refillAlertsEnabled }
          : {}),
        ...(input.appointmentAlertsEnabled !== undefined
          ? { appointmentAlertsEnabled: input.appointmentAlertsEnabled }
          : {}),
      },
    });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      entityType: "User",
      entityId: userId,
      action: "USER_PROFILE_UPDATED",
      metadata: { updatedFields: Object.keys(input) },
      tx,
    });

    return user;
  });

  return updated;
}

