import { Router } from "express";
import * as medicineController from "../controllers/medicine.controller.js";
import { sensitiveRateLimiter } from "../middleware/rate-limit.middleware.js";
import { validate } from "../middleware/validation.middleware.js";
import { personIdParamSchema } from "../schemas/common.schema.js";
import {
  createMedicineSchema,
  medicineIdParamSchema,
  updateMedicineSchema,
} from "../schemas/medicine.schema.js";

export const medicineRoutes = Router();

medicineRoutes.post(
  "/people/:personId/medicines",
  validate({ params: personIdParamSchema, body: createMedicineSchema }),
  medicineController.createMedicine,
);
medicineRoutes.get(
  "/people/:personId/medicines",
  validate({ params: personIdParamSchema }),
  medicineController.listMedicines,
);
medicineRoutes.get(
  "/medicines/:medicineId",
  validate({ params: medicineIdParamSchema }),
  medicineController.getMedicine,
);
medicineRoutes.patch(
  "/medicines/:medicineId",
  validate({ params: medicineIdParamSchema, body: updateMedicineSchema }),
  medicineController.updateMedicine,
);
medicineRoutes.delete(
  "/medicines/:medicineId",
  sensitiveRateLimiter,
  validate({ params: medicineIdParamSchema }),
  medicineController.deleteMedicine,
);
