import { z } from "zod";
import { idStringSchema } from "./common.schema.js";

export const parentTokenParamSchema = z.object({
  token: z.string().trim().min(16).max(256),
});

export const parentDoseActionParamSchema = z.object({
  token: z.string().trim().min(16).max(256),
  doseId: idStringSchema,
});

export const parentAccessScopeSchema = z.enum([
  "READ_DOSES",
  "CONFIRM_DOSE",
  "SKIP_DOSE",
]);

export const createParentAccessTokenSchema = z
  .object({
    label: z.string().trim().min(1).max(80).nullable().optional(),
    expiresInHours: z.number().int().min(1).max(24 * 90).default(24 * 30),
    scopes: z
      .array(parentAccessScopeSchema)
      .min(1)
      .default(["READ_DOSES", "CONFIRM_DOSE", "SKIP_DOSE"]),
  })
  .strict()
  .default({
    expiresInHours: 24 * 30,
    scopes: ["READ_DOSES", "CONFIRM_DOSE", "SKIP_DOSE"],
  });

