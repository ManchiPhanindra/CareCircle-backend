import { z } from "zod";
import { ianaTimezoneSchema, localDateStringSchema } from "./common.schema.js";

export const createPersonSchema = z
  .object({
    fullName: z.string().trim().min(1).max(120),
    preferredName: z.string().trim().min(1).max(80).nullable().optional(),
    relationship: z.string().trim().min(1).max(60).nullable().optional(),
    dateOfBirth: localDateStringSchema.nullable().optional(),
    timezone: ianaTimezoneSchema.default("UTC"),
    confirmationGraceMinutes: z.number().int().min(5).max(180).default(30),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();

export const updatePersonSchema = z
  .object({
    fullName: z.string().trim().min(1).max(120).optional(),
    preferredName: z.string().trim().min(1).max(80).nullable().optional(),
    relationship: z.string().trim().min(1).max(60).nullable().optional(),
    dateOfBirth: localDateStringSchema.nullable().optional(),
    timezone: ianaTimezoneSchema.optional(),
    confirmationGraceMinutes: z.number().int().min(5).max(180).optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();

export type CreatePersonInput = z.infer<typeof createPersonSchema>;
export type UpdatePersonInput = z.infer<typeof updatePersonSchema>;

