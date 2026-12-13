import { Router } from "express";
import * as doseController from "../controllers/dose.controller.js";
import { validate } from "../middleware/validation.middleware.js";
import { personIdParamSchema } from "../schemas/common.schema.js";
import {
  confirmDoseBodySchema,
  doseIdParamSchema,
  listDosesQuerySchema,
  skipDoseBodySchema,
} from "../schemas/dose.schema.js";

export const doseRoutes = Router();

doseRoutes.get(
  "/people/:personId/doses/today",
  validate({ params: personIdParamSchema }),
  doseController.getTodayDoses,
);
doseRoutes.get(
  "/people/:personId/doses/history",
  validate({ params: personIdParamSchema, query: listDosesQuerySchema }),
  doseController.getDoseHistory,
);
doseRoutes.get(
  "/people/:personId/doses",
  validate({ params: personIdParamSchema, query: listDosesQuerySchema }),
  doseController.listDoses,
);
doseRoutes.get(
  "/doses/:doseId",
  validate({ params: doseIdParamSchema }),
  doseController.getDose,
);
doseRoutes.post(
  "/doses/:doseId/confirm",
  validate({ params: doseIdParamSchema, body: confirmDoseBodySchema }),
  doseController.confirmDose,
);
doseRoutes.post(
  "/doses/:doseId/skip",
  validate({ params: doseIdParamSchema, body: skipDoseBodySchema }),
  doseController.skipDose,
);
