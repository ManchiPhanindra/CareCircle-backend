import { z } from "zod";
import {
  idStringSchema,
  isoDatetimeSchema,
  localDateStringSchema,
} from "./common.schema.js";

export const doseIdParamSchema = z.object({
  doseId: idStringSchema,
});

export const doseStatusSchema = z.enum([
  "UPCOMING",
  "TAKEN",
  "SKIPPED",
  "MISSED",
  "UNCONFIRMED",
  "CANCELLED",
]);

export const listDosesQuerySchema = z.object({
  status: doseStatusSchema.optional(),
  from: isoDatetimeSchema.optional(),
  to: isoDatetimeSchema.optional(),
  date: localDateStringSchema.optional(),
  medicineId: idStringSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const confirmDoseBodySchema = z
  .object({
    note: z.string().trim().max(500).nullable().optional(),
    confirmedAt: isoDatetimeSchema.optional(),
  })
  .strict()
  .default({});

export const skipDoseBodySchema = z
  .object({
    note: z.string().trim().max(500).nullable().optional(),
  })
  .strict()
  .default({});

