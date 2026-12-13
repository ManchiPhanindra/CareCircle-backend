import { Router } from "express";
import * as refillController from "../controllers/refill.controller.js";
import { validate } from "../middleware/validation.middleware.js";
import { personIdParamSchema } from "../schemas/common.schema.js";
import { medicineIdParamSchema } from "../schemas/medicine.schema.js";
import {
  createRefillSchema,
  refillIdParamSchema,
  updateRefillSchema,
} from "../schemas/refill.schema.js";

export const refillRoutes = Router();

refillRoutes.post(
  "/medicines/:medicineId/refills",
  validate({ params: medicineIdParamSchema, body: createRefillSchema }),
  refillController.createRefill,
);
refillRoutes.get(
  "/people/:personId/refills",
  validate({ params: personIdParamSchema }),
  refillController.listPersonRefills,
);
refillRoutes.patch(
  "/refills/:refillId",
  validate({ params: refillIdParamSchema, body: updateRefillSchema }),
  refillController.updateRefill,
);
