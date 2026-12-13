import { Resend } from "resend";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";
import { ensureUpcomingDosesForPerson } from "./schedule.service.js";

export interface EmailPayload {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
}

type EmailSender = (payload: EmailPayload) => Promise<{ id?: string | null }>;

let customEmailSender: EmailSender | null = null;
const resendClient = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

export function setCustomEmailSender(sender: EmailSender | null): void {
  customEmailSender = sender;
}

async function sendEmail(payload: EmailPayload): Promise<string | null> {
  if (customEmailSender) {
    const res = await customEmailSender(payload);
    return res.id ?? null;
  }

  if (!resendClient) {
    logger.warn(
      { to: payload.to, subject: payload.subject },
      "RESEND_API_KEY is not configured; skipping outbound email delivery",
    );
    return null;
  }

  const res = await resendClient.emails.send(
    {
      from: env.EMAIL_FROM,
      to: payload.to,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    },
    { idempotencyKey: payload.idempotencyKey },
  );

  if (res.error) {
    throw new Error(res.error.message);
  }

  return res.data?.id ?? null;
}

async function dispatchIdempotentNotification(input: {
  personId: string;
  recipientUserId?: string | null;
  recipientContactId?: string | null;
  recipientEmail: string;
  type:
    | "UPCOMING_DOSE_REMINDER"
    | "MISSED_CONFIRMATION_ALERT"
    | "FAMILY_ALERT"
    | "REFILL_REMINDER"
    | "APPOINTMENT_REMINDER";
  subject: string;
  bodySummary: string;
  idempotencyKey: string;
  doseLogId?: string | null;
  appointmentId?: string | null;
  refillTrackingId?: string | null;
}): Promise<boolean> {
  const existing = await prisma.notification.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
  });
  if (existing) {
    return false;
  }

  const created = await prisma.notification.create({
    data: {
      personId: input.personId,
      recipientUserId: input.recipientUserId ?? null,
      recipientContactId: input.recipientContactId ?? null,
      recipientEmail: input.recipientEmail,
      type: input.type,
      channel: "EMAIL",
      status: "PENDING",
      subject: input.subject,
      bodySummary: input.bodySummary,
      idempotencyKey: input.idempotencyKey,
      doseLogId: input.doseLogId ?? null,
      appointmentId: input.appointmentId ?? null,
      refillTrackingId: input.refillTrackingId ?? null,
      attempts: 1,
    },
  });

  try {
    const providerMessageId = await sendEmail({
      to: input.recipientEmail,
      subject: input.subject,
      html: `<p>${input.bodySummary}</p>`,
      text: input.bodySummary,
      idempotencyKey: input.idempotencyKey,
    });

    await prisma.notification.update({
      where: { id: created.id },
      data: {
        status: "SENT",
        providerMessageId,
        sentAt: new Date(),
      },
    });
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Email send failed";
    await prisma.notification.update({
      where: { id: created.id },
      data: {
        status: "FAILED",
        errorMessage: message,
      },
    });
    logger.error({ err, notificationId: created.id }, "Failed to send notification email");
    return false;
  }
}

export async function listUserNotifications(userId: string, limit = 50) {
  const notifications = await prisma.notification.findMany({
    where: {
      person: {
        archivedAt: null,
        OR: [
          { ownerId: userId },
          { memberships: { some: { userId } } },
        ],
      },
    },
    include: {
      person: {
        select: {
          id: true,
          fullName: true,
          preferredName: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  return notifications.map((n) => ({
    id: n.id,
    personId: n.personId,
    personName: n.person.preferredName || n.person.fullName,
    type: n.type,
    subject: n.subject,
    bodySummary: n.bodySummary,
    createdAt: n.createdAt,
    status: n.status,
    doseLogId: n.doseLogId,
    appointmentId: n.appointmentId,
    refillTrackingId: n.refillTrackingId,
  }));
}

export async function ensureDosesForAllActivePeople(daysAhead = 14) {
  const people = await prisma.person.findMany({
    where: { archivedAt: null },
    select: { id: true },
  });

  let createdCount = 0;
  for (const person of people) {
    const created = await ensureUpcomingDosesForPerson(person.id, daysAhead);
    createdCount += created;
  }

  return { peopleCount: people.length, createdCount };
}

export async function processUpcomingDoseReminders(windowMinutes = 15, now = new Date()) {
  const horizon = new Date(now.getTime() + windowMinutes * 60_000);
  const doses = await prisma.doseLog.findMany({
    where: {
      status: "UPCOMING",
      scheduledAt: {
        gte: now,
        lte: horizon,
      },
    },
    include: {
      person: {
        include: {
          owner: true,
        },
      },
    },
  });

  let sentCount = 0;
  for (const dose of doses) {
    const owner = dose.person.owner;
    if (!owner?.email || !owner.emailNotificationsEnabled) continue;

    const personLabel = dose.person.preferredName || dose.person.fullName;
    const sent = await dispatchIdempotentNotification({
      personId: dose.personId,
      recipientUserId: owner.id,
      recipientEmail: owner.email,
      type: "UPCOMING_DOSE_REMINDER",
      subject: `CareCircle Reminder: ${personLabel}'s ${dose.medicineNameSnapshot}`,
      bodySummary: `${personLabel} has ${dose.medicineNameSnapshot} (${dose.prescribedDoseSnapshot}) scheduled at ${dose.scheduledLocalTime}.`,
      idempotencyKey: `upcoming-dose:${dose.id}:user:${owner.id}`,
      doseLogId: dose.id,
    });
    if (sent) sentCount += 1;
  }

  return { checkedCount: doses.length, sentCount };
}

async function alertRecipientsForUnconfirmedDose(doseId: string): Promise<number> {
  const dose = await prisma.doseLog.findUnique({ where: { id: doseId } });
  if (!dose) return 0;

  const person = await prisma.person.findUnique({ where: { id: dose.personId } });
  if (!person) return 0;

  const owner = await prisma.user.findUnique({ where: { id: person.ownerId } });
  const contacts = await prisma.familyContact.findMany({
    where: { personId: person.id, receiveMissedDoseAlerts: true },
  });

  const personLabel = person.preferredName || person.fullName;
  const subject = `CareCircle Alert: Unconfirmed dose for ${personLabel}`;
  const bodySummary = `${personLabel}'s ${dose.medicineNameSnapshot} (${dose.prescribedDoseSnapshot}) scheduled for ${dose.scheduledLocalTime} on ${dose.scheduledLocalDate} has not been confirmed yet.`;

  let sentCount = 0;
  if (
    owner?.email &&
    owner.emailNotificationsEnabled !== false &&
    owner.missedDoseAlertsEnabled !== false
  ) {
    const sent = await dispatchIdempotentNotification({
      personId: dose.personId,
      recipientUserId: owner.id,
      recipientEmail: owner.email,
      type: "MISSED_CONFIRMATION_ALERT",
      subject,
      bodySummary,
      idempotencyKey: `missed-confirmation:${dose.id}:user:${owner.id}`,
      doseLogId: dose.id,
    });
    if (sent) sentCount += 1;
  }

  for (const contact of contacts) {
    if (!contact.email) continue;
    const sent = await dispatchIdempotentNotification({
      personId: dose.personId,
      recipientContactId: contact.id,
      recipientEmail: contact.email,
      type: "FAMILY_ALERT",
      subject,
      bodySummary,
      idempotencyKey: `missed-confirmation:${dose.id}:contact:${contact.id}`,
      doseLogId: dose.id,
    });
    if (sent) sentCount += 1;
  }

  return sentCount;
}

export async function processMissedConfirmationForDose(
  doseLogId: string,
  now = new Date(),
) {
  const dose = await prisma.doseLog.findUnique({ where: { id: doseLogId } });
  if (!dose) {
    return { updated: false, alertsSent: 0 };
  }

  if (dose.status !== "UPCOMING" || dose.confirmationDeadlineAt > now) {
    return { updated: false, alertsSent: 0 };
  }

  await prisma.doseLog.update({
    where: { id: dose.id },
    data: {
      status: "UNCONFIRMED",
      missedDetectedAt: now,
    },
  });

  const alertsSent = await alertRecipientsForUnconfirmedDose(dose.id);
  return { updated: true, alertsSent };
}

export async function processMissedConfirmationAlerts(now = new Date()) {
  const overdueDoses = await prisma.doseLog.findMany({
    where: {
      status: "UPCOMING",
      confirmationDeadlineAt: { lte: now },
    },
    select: { id: true },
  });

  let newlyUnconfirmedCount = 0;
  let alertsSent = 0;

  for (const dose of overdueDoses) {
    const res = await processMissedConfirmationForDose(dose.id, now);
    if (res.updated) newlyUnconfirmedCount += 1;
    alertsSent += res.alertsSent;
  }

  return { newlyUnconfirmedCount, alertsSent };
}

export async function processRefillReminders() {
  const refills = await prisma.refillTracking.findMany();

  let lowStockCount = 0;
  let alertsSent = 0;
  const dateKey = new Date().toISOString().slice(0, 10);

  for (const refill of refills) {
    if (refill.quantityRemaining > refill.lowStockThreshold) continue;
    lowStockCount += 1;

    const person = await prisma.person.findUnique({ where: { id: refill.personId } });
    const medicine = await prisma.medicine.findUnique({ where: { id: refill.medicineId } });
    if (!person || !medicine) continue;

    const owner = await prisma.user.findUnique({ where: { id: person.ownerId } });
    if (
      !owner?.email ||
      owner.emailNotificationsEnabled === false ||
      owner.refillAlertsEnabled === false
    ) {
      continue;
    }

    const personLabel = person.preferredName || person.fullName;
    const sent = await dispatchIdempotentNotification({
      personId: refill.personId,
      recipientUserId: owner.id,
      recipientEmail: owner.email,
      type: "REFILL_REMINDER",
      subject: `CareCircle Refill Reminder: ${medicine.name} for ${personLabel}`,
      bodySummary: `${personLabel}'s ${medicine.name} has ${refill.quantityRemaining} ${refill.unit} remaining (low stock threshold: ${refill.lowStockThreshold}).`,
      idempotencyKey: `refill:${refill.id}:${dateKey}:user:${owner.id}`,
      refillTrackingId: refill.id,
    });
    if (sent) alertsSent += 1;
  }

  return { lowStockCount, alertsSent };
}

export async function processAppointmentReminders(hoursAhead = 24, now = new Date()) {
  const horizon = new Date(now.getTime() + hoursAhead * 3600_000);
  const appointments = await prisma.appointment.findMany({
    where: {
      status: "SCHEDULED",
      scheduledAt: {
        gte: now,
        lte: horizon,
      },
    },
  });

  let alertsSent = 0;
  for (const appt of appointments) {
    const person = await prisma.person.findUnique({ where: { id: appt.personId } });
    if (!person) continue;

    const owner = await prisma.user.findUnique({ where: { id: person.ownerId } });
    if (
      !owner?.email ||
      owner.emailNotificationsEnabled === false ||
      owner.appointmentAlertsEnabled === false
    ) {
      continue;
    }

    const personLabel = person.preferredName || person.fullName;
    const sent = await dispatchIdempotentNotification({
      personId: appt.personId,
      recipientUserId: owner.id,
      recipientEmail: owner.email,
      type: "APPOINTMENT_REMINDER",
      subject: `CareCircle Appointment Reminder: ${appt.title} for ${personLabel}`,
      bodySummary: `${personLabel} has an upcoming appointment "${appt.title}" scheduled at ${appt.scheduledAt.toISOString()}.`,
      idempotencyKey: `appointment:${appt.id}:user:${owner.id}`,
      appointmentId: appt.id,
    });
    if (sent) alertsSent += 1;
  }

  return { appointmentsChecked: appointments.length, alertsSent };
}
