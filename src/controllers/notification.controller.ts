import type { Request, Response } from "express";
import * as notificationService from "../services/notification.service.js";
import { getAuthUserId } from "../utils/request.js";
import { sendSuccess } from "../utils/response.js";

export async function listNotifications(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = getAuthUserId(req);
  const rawLimit = Number(req.query["limit"]);
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0 && rawLimit <= 100
      ? Math.floor(rawLimit)
      : 50;

  const data = await notificationService.listUserNotifications(userId, limit);
  sendSuccess(res, data);
}
