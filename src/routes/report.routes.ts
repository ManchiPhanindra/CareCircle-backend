import { Router } from "express";
import * as reportController from "../controllers/report.controller.js";
import { validate } from "../middleware/validation.middleware.js";
import { personIdParamSchema } from "../schemas/common.schema.js";
import {
  adherenceReportQuerySchema,
  exportReportQuerySchema,
} from "../schemas/report.schema.js";

export const reportRoutes = Router();

reportRoutes.get(
  "/people/:personId/reports/adherence",
  validate({ params: personIdParamSchema, query: adherenceReportQuerySchema }),
  reportController.getAdherenceReport,
);
reportRoutes.get(
  "/people/:personId/reports/weekly",
  validate({ params: personIdParamSchema }),
  reportController.getWeeklyReport,
);
reportRoutes.get(
  "/people/:personId/reports/monthly",
  validate({ params: personIdParamSchema }),
  reportController.getMonthlyReport,
);
reportRoutes.get(
  "/people/:personId/reports/export",
  validate({ params: personIdParamSchema, query: exportReportQuerySchema }),
  reportController.exportReport,
);
