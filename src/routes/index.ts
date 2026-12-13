import { Router } from "express";
import { requireAuthMiddleware } from "../middleware/auth.middleware.js";
import { appointmentRoutes } from "./appointment.routes.js";
import { doseRoutes } from "./dose.routes.js";
import { mcpRoutes } from "./mcp.routes.js";
import { medicineRoutes } from "./medicine.routes.js";
import { notificationRoutes } from "./notification.routes.js";
import { parentAccessRoutes } from "./parent-access.routes.js";
import { peopleRoutes } from "./people.routes.js";
import { refillRoutes } from "./refill.routes.js";
import { reportRoutes } from "./report.routes.js";
import { scheduleRoutes } from "./schedule.routes.js";
import { userRoutes } from "./user.routes.js";
import { vitalsRoutes } from "./vitals.routes.js";

export const apiV1Router = Router();

// Public token-scoped parent endpoints and service-token-authenticated MCP endpoints
// must be mounted outside the Clerk-protected sub-router so Clerk auth middleware
// never intercepts /parent/:token or /mcp/* requests.
apiV1Router.use(parentAccessRoutes);
apiV1Router.use(mcpRoutes);

const protectedRouter = Router();
protectedRouter.use(requireAuthMiddleware);
protectedRouter.use(userRoutes);
protectedRouter.use(peopleRoutes);
protectedRouter.use(medicineRoutes);
protectedRouter.use(scheduleRoutes);
protectedRouter.use(doseRoutes);
protectedRouter.use(appointmentRoutes);
protectedRouter.use(vitalsRoutes);
protectedRouter.use(reportRoutes);
protectedRouter.use(refillRoutes);
protectedRouter.use(notificationRoutes);

apiV1Router.use(protectedRouter);
