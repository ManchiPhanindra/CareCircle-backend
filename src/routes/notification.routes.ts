import { Router } from "express";
import * as notificationController from "../controllers/notification.controller.js";

export const notificationRoutes = Router();

notificationRoutes.get("/notifications", notificationController.listNotifications);
