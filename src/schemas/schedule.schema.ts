import { z } from "zod";
import {
  idStringSchema,
  localDateStringSchema,
  time24hSchema,
} from "./common.schema.js";

export const scheduleIdParamSchema = z.object({
  scheduleId: idStringSchema,
});

export const recurrenceTypeSchema = z.enum([
  "DAILY",
  "WEEKDAYS",
  "CUSTOM_DAYS",
]);

export const createScheduleSchema = z
  .object({
    times: z
      .array(time24hSchema)
      .min(1, "At least one schedule time is required")
      .max(12),
    daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    recurrenceType: recurrenceTypeSchema.default("DAILY"),
    startDate: localDateStringSchema,
    endDate: localDateStringSchema.nullable().optional(),
    durationDays: z.number().int().min(1).max(3650).nullable().optional(),
    confirmationGraceMinutes: z
      .number()
      .int()
      .min(5)
      .max(180)
      .nullable()
      .optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.recurrenceType === "CUSTOM_DAYS" && data.daysOfWeek.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["daysOfWeek"],
        message: "daysOfWeek is required when recurrenceType is CUSTOM_DAYS",
      });
    }
    if (data.endDate && data.endDate < data.startDate) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "endDate must be on or after startDate",
      });
    }
  });

export const updateScheduleSchema = z
  .object({
    times: z.array(time24hSchema).min(1).max(12).optional(),
    daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).optional(),
    recurrenceType: recurrenceTypeSchema.optional(),
    startDate: localDateStringSchema.optional(),
    endDate: localDateStringSchema.nullable().optional(),
    durationDays: z.number().int().min(1).max(3650).nullable().optional(),
    confirmationGraceMinutes: z
      .number()
      .int()
      .min(5)
      .max(180)
      .nullable()
      .optional(),
  })
  .strict();

export type CreateScheduleInput = z.infer<typeof createScheduleSchema>;
export type UpdateScheduleInput = z.infer<typeof updateScheduleSchema>;

