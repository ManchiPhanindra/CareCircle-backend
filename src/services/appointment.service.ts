import { prisma } from "../config/database.js";
import type { AppointmentStatus, Prisma } from "../generated/prisma/client.js";
import { recordAuditLog } from "./audit.service.js";
import {
  assertAppointmentAccess,
  assertPersonAccess,
} from "./authorization.service.js";

export async function createAppointment(
  userId: string,
  personId: string,
  input: {
    title: string;
    doctorName?: string | null | undefined;
    specialty?: string | null | undefined;
    location?: string | null | undefined;
    scheduledAt: string;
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
    const appointment = await tx.appointment.create({
      data: {
        personId,
        createdByUserId: userId,
        title: input.title,
        doctorName: input.doctorName ?? null,
        specialty: input.specialty ?? null,
        location: input.location ?? null,
        scheduledAt: new Date(input.scheduledAt),
        timezone: input.timezone ?? person.timezone,
        notes: input.notes ?? null,
        status: "SCHEDULED",
      },
    });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId,
      entityType: "Appointment",
      entityId: appointment.id,
      action: "APPOINTMENT_CREATED",
      metadata: { scheduledAt: appointment.scheduledAt.toISOString() },
      tx,
    });

    return appointment;
  });
}

export async function listAppointments(
  userId: string,
  personId: string,
  query: {
    status?: AppointmentStatus | undefined;
    upcomingOnly?: boolean | undefined;
  },
) {
  await assertPersonAccess(userId, personId, "READ");

  const where: Prisma.AppointmentWhereInput = {
    personId,
    ...(query.status ? { status: query.status } : {}),
    ...(query.upcomingOnly
      ? { scheduledAt: { gte: new Date() }, status: "SCHEDULED" }
      : {}),
  };

  return prisma.appointment.findMany({
    where,
    orderBy: { scheduledAt: "asc" },
  });
}

export async function updateAppointment(
  userId: string,
  appointmentId: string,
  input: {
    title?: string | undefined;
    doctorName?: string | null | undefined;
    specialty?: string | null | undefined;
    location?: string | null | undefined;
    scheduledAt?: string | undefined;
    timezone?: string | undefined;
    notes?: string | null | undefined;
    status?: AppointmentStatus | undefined;
  },
) {
  const { appointment } = await assertAppointmentAccess(
    userId,
    appointmentId,
    "MANAGE_MEDICINES",
  );

  return prisma.$transaction(async (tx) => {
    const updated = await tx.appointment.update({
      where: { id: appointmentId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.doctorName !== undefined
          ? { doctorName: input.doctorName }
          : {}),
        ...(input.specialty !== undefined
          ? { specialty: input.specialty }
          : {}),
        ...(input.location !== undefined ? { location: input.location } : {}),
        ...(input.scheduledAt !== undefined
          ? { scheduledAt: new Date(input.scheduledAt), reminderSentAt: null }
          : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId: appointment.personId,
      entityType: "Appointment",
      entityId: appointmentId,
      action: "APPOINTMENT_UPDATED",
      metadata: { updatedFields: Object.keys(input) },
      tx,
    });

    return updated;
  });
}

export async function deleteAppointment(userId: string, appointmentId: string) {
  const { appointment } = await assertAppointmentAccess(
    userId,
    appointmentId,
    "MANAGE_MEDICINES",
  );

  return prisma.$transaction(async (tx) => {
    await tx.appointment.delete({ where: { id: appointmentId } });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId: appointment.personId,
      entityType: "Appointment",
      entityId: appointmentId,
      action: "APPOINTMENT_DELETED",
      tx,
    });

    return { deleted: true, id: appointmentId };
  });
}

