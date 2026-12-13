import { z } from "zod";
import {
  idStringSchema,
  isoDatetimeSchema,
  localDateStringSchema,
  time24hSchema,
} from "./common.schema.js";
import { vitalTypeSchema } from "./vitals.schema.js";

export const weekdayNameSchema = z.enum([
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
]);

export const mcpCreateCarePlanSchema = z
  .object({
    person: idStringSchema,
    medicines: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(150),
            dose: z.string().trim().min(1).max(150),
            times: z.array(time24hSchema).min(1).max(12),
            days: z.array(weekdayNameSchema).optional().default([]),
            notes: z.string().trim().max(1000).nullable().optional(),
            startDate: localDateStringSchema.optional(),
            durationDays: z.number().int().min(1).max(3650).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(25),
    family_contacts: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(120),
            relationship: z.string().trim().max(60).optional(),
            email: z.string().trim().email().optional(),
            phone: z.string().trim().min(5).max(30).optional(),
          })
          .strict(),
      )
      .default([]),
  })
  .strict();

export const mcpUpdateMedicineSchema = z
  .object({
    medicineId: idStringSchema,
    name: z.string().trim().min(1).max(150).optional(),
    dose: z.string().trim().min(1).max(150).optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    times: z.array(time24hSchema).min(1).max(12).optional(),
    days: z.array(weekdayNameSchema).optional(),
    startDate: localDateStringSchema.optional(),
    endDate: localDateStringSchema.nullable().optional(),
    durationDays: z.number().int().min(1).max(3650).nullable().optional(),
  })
  .strict();

export const mcpAddAppointmentSchema = z
  .object({
    person: idStringSchema,
    title: z.string().trim().min(1).max(160),
    doctorName: z.string().trim().max(120).optional(),
    specialty: z.string().trim().max(100).optional(),
    location: z.string().trim().max(255).optional(),
    scheduledAt: isoDatetimeSchema,
    notes: z.string().trim().max(1000).optional(),
  })
  .strict();

export const mcpLogVitalsSchema = z
  .object({
    person: idStringSchema,
    type: vitalTypeSchema,
    valueText: z.string().trim().min(1).max(64),
    numericValue: z.number().finite().optional(),
    secondaryValue: z.number().finite().optional(),
    unit: z.string().trim().min(1).max(40),
    recordedAt: isoDatetimeSchema.optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict();

export const mcpGetAdherenceReportSchema = z
  .object({
    person: idStringSchema,
    period: z.enum(["weekly", "monthly", "custom"]).default("weekly"),
    from: isoDatetimeSchema.optional(),
    to: isoDatetimeSchema.optional(),
    days: z.number().int().min(1).max(365).optional(),
  })
  .strict();

export const mcpListPeopleSchema = z.object({}).strict();

export const mcpListMedicinesSchema = z
  .object({
    person: idStringSchema,
  })
  .strict();

