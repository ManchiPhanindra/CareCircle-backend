import { Router } from "express";
import * as vitalsController from "../controllers/vitals.controller.js";
import { validate } from "../middleware/validation.middleware.js";
import { personIdParamSchema } from "../schemas/common.schema.js";
import {
  createVitalRecordSchema,
  listVitalsQuerySchema,
} from "../schemas/vitals.schema.js";

export const vitalsRoutes = Router();

vitalsRoutes.post(
  "/people/:personId/vitals",
  validate({ params: personIdParamSchema, body: createVitalRecordSchema }),
  vitalsController.createVitalRecord,
);
vitalsRoutes.get(
  "/people/:personId/vitals",
  validate({ params: personIdParamSchema, query: listVitalsQuerySchema }),
  vitalsController.listVitalRecords,
);
