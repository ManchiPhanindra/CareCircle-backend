import { z } from "zod";
import { ianaTimezoneSchema } from "./common.schema.js";

export const updateUserProfileSchema = z
  .object({
    firstName: z.string().trim().min(1).max(80).nullable().optional(),
    lastName: z.string().trim().min(1).max(80).nullable().optional(),
    phone: z.string().trim().min(5).max(30).nullable().optional(),
    timezone: ianaTimezoneSchema.optional(),
    emailNotificationsEnabled: z.boolean().optional(),
    missedDoseAlertsEnabled: z.boolean().optional(),
    refillAlertsEnabled: z.boolean().optional(),
    appointmentAlertsEnabled: z.boolean().optional(),
  })
  .strict();

export type UpdateUserProfileInput = z.infer<typeof updateUserProfileSchema>;

