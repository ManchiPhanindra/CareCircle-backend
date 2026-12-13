import { z } from "zod";
import { ianaTimezoneSchema, isoDatetimeSchema } from "./common.schema.js";

export const vitalTypeSchema = z.enum([
  "BLOOD_PRESSURE",
  "BLOOD_GLUCOSE",
  "HEART_RATE",
  "WEIGHT",
  "TEMPERATURE",
  "SPO2",
  "OTHER",
]);

export const createVitalRecordSchema = z
  .object({
    type: vitalTypeSchema,
    valueText: z.string().trim().min(1).max(64),
    numericValue: z.number().finite().nullable().optional(),
    secondaryValue: z.number().finite().nullable().optional(),
    unit: z.string().trim().min(1).max(40),
    recordedAt: isoDatetimeSchema.optional(),
    timezone: ianaTimezoneSchema.optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
  })
  .strict();

export const listVitalsQuerySchema = z.object({
  type: vitalTypeSchema.optional(),
  from: isoDatetimeSchema.optional(),
  to: isoDatetimeSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

