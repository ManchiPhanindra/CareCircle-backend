import { z } from "zod";
import {
  ianaTimezoneSchema,
  idStringSchema,
  isoDatetimeSchema,
} from "./common.schema.js";

export const appointmentIdParamSchema = z.object({
  appointmentId: idStringSchema,
});

export const appointmentStatusSchema = z.enum([
  "SCHEDULED",
  "COMPLETED",
  "CANCELLED",
]);

export const createAppointmentSchema = z
  .object({
    title: z.string().trim().min(1).max(160),
    doctorName: z.string().trim().min(1).max(120).nullable().optional(),
    specialty: z.string().trim().min(1).max(100).nullable().optional(),
    location: z.string().trim().min(1).max(255).nullable().optional(),
    scheduledAt: isoDatetimeSchema,
    timezone: ianaTimezoneSchema.optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
  })
  .strict();

export const updateAppointmentSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    doctorName: z.string().trim().min(1).max(120).nullable().optional(),
    specialty: z.string().trim().min(1).max(100).nullable().optional(),
    location: z.string().trim().min(1).max(255).nullable().optional(),
    scheduledAt: isoDatetimeSchema.optional(),
    timezone: ianaTimezoneSchema.optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    status: appointmentStatusSchema.optional(),
  })
  .strict();

export const listAppointmentsQuerySchema = z.object({
  status: appointmentStatusSchema.optional(),
  upcomingOnly: z.coerce.boolean().optional(),
});

