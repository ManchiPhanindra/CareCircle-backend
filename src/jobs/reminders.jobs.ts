import { schedules, task, wait } from "@trigger.dev/sdk/v3";
import { escalateProlongedUnconfirmedToMissed } from "../services/dose.service.js";
import {
  ensureDosesForAllActivePeople,
  processAppointmentReminders,
  processMissedConfirmationAlerts,
  processMissedConfirmationForDose,
  processRefillReminders,
  processUpcomingDoseReminders,
} from "../services/notification.service.js";

/**
 * Waits until a dose's configured confirmation deadline (e.g., 30 minutes after scheduled time),
 * then verifies whether the dose was confirmed and alerts authorized family contacts if unconfirmed.
 */
export const doseFollowUpCheckJob = task({
  id: "carecircle-dose-follow-up-check",
  retry: {
    maxAttempts: 3,
  },
  run: async (payload: { doseLogId: string; confirmationDeadlineIso: string }) => {
    const deadline = new Date(payload.confirmationDeadlineIso);
    if (deadline.getTime() > Date.now()) {
      await wait.until({ date: deadline });
    }
    return processMissedConfirmationForDose(payload.doseLogId);
  },
});

/**
 * Periodic 5-minute check that ensures upcoming doses are generated, dispatches upcoming dose reminders,
 * and checks any overdue UPCOMING doses past their confirmation deadline.
 */
export const doseReminderSweepJob = schedules.task({
  id: "carecircle-dose-reminder-sweep",
  cron: "*/5 * * * *",
  run: async () => {
    const generated = await ensureDosesForAllActivePeople(14);
    const reminders = await processUpcomingDoseReminders(15);
    const missedAlerts = await processMissedConfirmationAlerts();
    return { generated, reminders, missedAlerts };
  },
});

/**
 * Hourly sweep for refill low-stock alerts, 24-hour appointment reminders,
 * and escalation of prolonged (>24h) unconfirmed doses to MISSED.
 */
export const refillAndAppointmentSweepJob = schedules.task({
  id: "carecircle-refill-appointment-sweep",
  cron: "0 * * * *",
  run: async () => {
    const refills = await processRefillReminders();
    const appointments = await processAppointmentReminders(24);
    const escalatedToMissed = await escalateProlongedUnconfirmedToMissed(24);
    return { refills, appointments, escalatedToMissed };
  },
});

