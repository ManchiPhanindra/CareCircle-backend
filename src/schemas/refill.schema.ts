import { z } from "zod";
import { idStringSchema, isoDatetimeSchema } from "./common.schema.js";

export const refillIdParamSchema = z.object({
  refillId: idStringSchema,
});

export const createRefillSchema = z
  .object({
    quantityRemaining: z.number().min(0).max(10000),
    unit: z.string().trim().min(1).max(40).default("units"),
    lowStockThreshold: z.number().min(0).max(1000).default(5),
    prescriptionRefillsLeft: z.number().int().min(0).max(99).nullable().optional(),
    lastRefilledAt: isoDatetimeSchema.nullable().optional(),
    nextRefillDueAt: isoDatetimeSchema.nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export const updateRefillSchema = z
  .object({
    quantityRemaining: z.number().min(0).max(10000).optional(),
    unit: z.string().trim().min(1).max(40).optional(),
    lowStockThreshold: z.number().min(0).max(1000).optional(),
    prescriptionRefillsLeft: z.number().int().min(0).max(99).nullable().optional(),
    lastRefilledAt: isoDatetimeSchema.nullable().optional(),
    nextRefillDueAt: isoDatetimeSchema.nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

