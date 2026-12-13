import { z } from "zod";
import { idStringSchema } from "./common.schema.js";

export const medicineIdParamSchema = z.object({
  medicineId: idStringSchema,
});

export const medicineStatusSchema = z.enum([
  "DRAFT",
  "ACTIVE",
  "PAUSED",
  "DISCONTINUED",
  "CANCELLED",
]);

export const createMedicineSchema = z
  .object({
    name: z.string().trim().min(1).max(150),
    prescribedDose: z.string().trim().min(1).max(150),
    instructions: z.string().trim().max(1000).nullable().optional(),
    form: z.string().trim().max(60).nullable().optional(),
    status: medicineStatusSchema.default("ACTIVE"),
    isVerified: z.boolean().optional(),
  })
  .strict();

export const updateMedicineSchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    prescribedDose: z.string().trim().min(1).max(150).optional(),
    instructions: z.string().trim().max(1000).nullable().optional(),
    form: z.string().trim().max(60).nullable().optional(),
    status: medicineStatusSchema.optional(),
    isVerified: z.boolean().optional(),
  })
  .strict();

export type CreateMedicineInput = z.infer<typeof createMedicineSchema>;
export type UpdateMedicineInput = z.infer<typeof updateMedicineSchema>;

