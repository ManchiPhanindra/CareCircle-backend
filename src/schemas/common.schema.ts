import { z } from "zod";
import { isValidIanaTimezone } from "../utils/timezone.js";

export const idStringSchema = z.string().trim().min(1).max(128);

export const ianaTimezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine((val) => isValidIanaTimezone(val), {
    message: "Must be a valid IANA timezone (e.g. 'America/New_York', 'Asia/Kolkata')",
  });

export const localDateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format");

export const time24hSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be in 24-hour HH:mm format");

export const isoDatetimeSchema = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: "Must be a valid ISO-8601 datetime string",
  });

export const personIdParamSchema = z.object({
  personId: idStringSchema,
});

export const paginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

