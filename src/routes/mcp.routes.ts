import { Router } from "express";
import * as mcpController from "../controllers/mcp.controller.js";
import { sensitiveRateLimiter } from "../middleware/rate-limit.middleware.js";

export const mcpRoutes = Router();

mcpRoutes.use("/mcp", sensitiveRateLimiter, mcpController.requireMcpAuthMiddleware);

mcpRoutes.post("/mcp/rpc", mcpController.handleMcpRpc);
mcpRoutes.post("/mcp/tools/list_people", mcpController.invokeListPeople);
mcpRoutes.post("/mcp/tools/list_medicines", mcpController.invokeListMedicines);
mcpRoutes.post("/mcp/tools/create_care_plan", mcpController.invokeCreateCarePlan);
mcpRoutes.post("/mcp/tools/update_medicine", mcpController.invokeUpdateMedicine);
mcpRoutes.post("/mcp/tools/add_appointment", mcpController.invokeAddAppointment);
mcpRoutes.post("/mcp/tools/log_vitals", mcpController.invokeLogVitals);
mcpRoutes.post("/mcp/tools/get_adherence_report", mcpController.invokeGetAdherenceReport);

