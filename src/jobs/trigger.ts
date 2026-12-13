import { configure, tasks } from "@trigger.dev/sdk/v3";
import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";
import type { doseFollowUpCheckJob } from "./reminders.jobs.js";

let configured = false;

function ensureTriggerConfigured(): boolean {
  if (!env.TRIGGER_SECRET_KEY) {
    return false;
  }
  if (!configured) {
    configure({
      secretKey: env.TRIGGER_SECRET_KEY,
      baseURL: env.TRIGGER_API_URL,
    });
    configured = true;
  }
  return true;
}

export async function triggerDoseFollowUpCheck(params: {
  doseLogId: string;
  confirmationDeadlineAt: Date;
}): Promise<{ triggered: boolean; runId?: string }> {
  if (!ensureTriggerConfigured()) {
    return { triggered: false };
  }

  try {
    const handle = await tasks.trigger<typeof doseFollowUpCheckJob>(
      "carecircle-dose-follow-up-check",
      {
        doseLogId: params.doseLogId,
        confirmationDeadlineIso: params.confirmationDeadlineAt.toISOString(),
      },
      {
        idempotencyKey: `dose-follow-up:${params.doseLogId}`,
      },
    );
    return { triggered: true, runId: handle.id };
  } catch (err) {
    logger.warn(
      { err, doseLogId: params.doseLogId },
      "Failed to trigger Trigger.dev dose follow-up job",
    );
    return { triggered: false };
  }
}

