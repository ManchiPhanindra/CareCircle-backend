import { z } from "zod";
import { idStringSchema } from "./common.schema.js";

export const contactIdParamSchema = z.object({
  contactId: idStringSchema,
});

export const familyRoleSchema = z.enum(["OWNER", "CAREGIVER", "VIEWER"]);

export const createContactSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    relationship: z.string().trim().min(1).max(60).nullable().optional(),
    email: z.string().trim().email().max(255).nullable().optional(),
    phone: z.string().trim().min(5).max(30).nullable().optional(),
    role: familyRoleSchema.default("CAREGIVER"),
    receiveMissedDoseAlerts: z.boolean().default(true),
    receiveRefillAlerts: z.boolean().default(true),
    receiveAppointmentAlerts: z.boolean().default(true),
    isPrimary: z.boolean().default(false),
  })
  .strict()
  .refine((data) => Boolean(data.email || data.phone), {
    message: "At least one contact method (email or phone) is required",
  });

export const updateContactSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    relationship: z.string().trim().min(1).max(60).nullable().optional(),
    email: z.string().trim().email().max(255).nullable().optional(),
    phone: z.string().trim().min(5).max(30).nullable().optional(),
    role: familyRoleSchema.optional(),
    receiveMissedDoseAlerts: z.boolean().optional(),
    receiveRefillAlerts: z.boolean().optional(),
    receiveAppointmentAlerts: z.boolean().optional(),
    isPrimary: z.boolean().optional(),
  })
  .strict();

export type CreateContactInput = z.infer<typeof createContactSchema>;
export type UpdateContactInput = z.infer<typeof updateContactSchema>;

