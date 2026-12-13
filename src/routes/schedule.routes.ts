import { Router } from "express";
import * as scheduleController from "../controllers/schedule.controller.js";
import { validate } from "../middleware/validation.middleware.js";
import { medicineIdParamSchema } from "../schemas/medicine.schema.js";
import {
  createScheduleSchema,
  scheduleIdParamSchema,
  updateScheduleSchema,
} from "../schemas/schedule.schema.js";

export const scheduleRoutes = Router();

scheduleRoutes.post(
  "/medicines/:medicineId/schedules",
  validate({ params: medicineIdParamSchema, body: createScheduleSchema }),
  scheduleController.createSchedule,
);
scheduleRoutes.get(
  "/medicines/:medicineId/schedules",
  validate({ params: medicineIdParamSchema }),
  scheduleController.listSchedules,
);
scheduleRoutes.patch(
  "/schedules/:scheduleId",
  validate({ params: scheduleIdParamSchema, body: updateScheduleSchema }),
  scheduleController.updateSchedule,
);
scheduleRoutes.delete(
  "/schedules/:scheduleId",
  validate({ params: scheduleIdParamSchema }),
  scheduleController.deleteSchedule,
);
