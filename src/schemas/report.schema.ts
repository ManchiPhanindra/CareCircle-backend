import { z } from "zod";
import { isoDatetimeSchema } from "./common.schema.js";

export const adherenceReportQuerySchema = z.object({
  from: isoDatetimeSchema.optional(),
  to: isoDatetimeSchema.optional(),
  days: z.coerce.number().int().min(1).max(365).default(7),
});

export const exportReportQuerySchema = z.object({
  from: isoDatetimeSchema.optional(),
  to: isoDatetimeSchema.optional(),
  days: z.coerce.number().int().min(1).max(365).default(30),
  format: z.enum(["json", "csv"]).default("csv"),
});

