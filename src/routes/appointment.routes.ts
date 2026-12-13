import { Router } from "express";
import * as appointmentController from "../controllers/appointment.controller.js";
import { validate } from "../middleware/validation.middleware.js";
import {
  appointmentIdParamSchema,
  createAppointmentSchema,
  listAppointmentsQuerySchema,
  updateAppointmentSchema,
} from "../schemas/appointment.schema.js";
import { personIdParamSchema } from "../schemas/common.schema.js";

export const appointmentRoutes = Router();

appointmentRoutes.post(
  "/people/:personId/appointments",
  validate({ params: personIdParamSchema, body: createAppointmentSchema }),
  appointmentController.createAppointment,
);
appointmentRoutes.get(
  "/people/:personId/appointments",
  validate({ params: personIdParamSchema, query: listAppointmentsQuerySchema }),
  appointmentController.listAppointments,
);
appointmentRoutes.patch(
  "/appointments/:appointmentId",
  validate({ params: appointmentIdParamSchema, body: updateAppointmentSchema }),
  appointmentController.updateAppointment,
);
appointmentRoutes.delete(
  "/appointments/:appointmentId",
  validate({ params: appointmentIdParamSchema }),
  appointmentController.deleteAppointment,
);
