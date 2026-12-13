import { Router } from "express";
import { z } from "zod";
import * as parentAccessController from "../controllers/parent-access.controller.js";
import {
  requireAuthMiddleware,
  requireParentTokenScope,
} from "../middleware/auth.middleware.js";
import {
  parentAccessRateLimiter,
  sensitiveRateLimiter,
} from "../middleware/rate-limit.middleware.js";
import { validate } from "../middleware/validation.middleware.js";
import { idStringSchema, personIdParamSchema } from "../schemas/common.schema.js";
import {
  confirmDoseBodySchema,
  skipDoseBodySchema,
} from "../schemas/dose.schema.js";
import {
  createParentAccessTokenSchema,
  parentDoseActionParamSchema,
  parentTokenParamSchema,
} from "../schemas/parent-access.schema.js";

export const parentAccessRoutes = Router();

// Authenticated family management endpoints for minting & revoking parent links
parentAccessRoutes.post(
  "/people/:personId/parent-access",
  requireAuthMiddleware,
  sensitiveRateLimiter,
  validate({
    params: personIdParamSchema,
    body: createParentAccessTokenSchema,
  }),
  parentAccessController.createParentAccess,
);

parentAccessRoutes.delete(
  "/people/:personId/parent-access/:tokenId",
  requireAuthMiddleware,
  sensitiveRateLimiter,
  validate({
    params: z.object({
      personId: idStringSchema,
      tokenId: idStringSchema,
    }),
  }),
  parentAccessController.revokeParentAccess,
);

// Public token-scoped parent confirmation endpoints (rate-limited, no full account required)
parentAccessRoutes.get(
  "/parent/:token",
  parentAccessRateLimiter,
  validate({ params: parentTokenParamSchema }),
  requireParentTokenScope("READ_DOSES"),
  parentAccessController.getParentOverview,
);

parentAccessRoutes.get(
  "/parent/:token/doses/today",
  parentAccessRateLimiter,
  validate({ params: parentTokenParamSchema }),
  requireParentTokenScope("READ_DOSES"),
  parentAccessController.getParentTodayDoses,
);

parentAccessRoutes.post(
  "/parent/:token/doses/:doseId/confirm",
  parentAccessRateLimiter,
  validate({
    params: parentDoseActionParamSchema,
    body: confirmDoseBodySchema,
  }),
  requireParentTokenScope("CONFIRM_DOSE"),
  parentAccessController.parentConfirmDose,
);

parentAccessRoutes.post(
  "/parent/:token/doses/:doseId/skip",
  parentAccessRateLimiter,
  validate({
    params: parentDoseActionParamSchema,
    body: skipDoseBodySchema,
  }),
  requireParentTokenScope("SKIP_DOSE"),
  parentAccessController.parentSkipDose,
);

