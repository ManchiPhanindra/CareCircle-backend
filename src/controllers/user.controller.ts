import type { Request, Response } from "express";
import { env } from "../config/env.js";
import type { UpdateUserProfileInput } from "../schemas/user.schema.js";
import * as userService from "../services/user.service.js";
import { getAuthUserId, getValidatedBody } from "../utils/request.js";
import { sendSuccess } from "../utils/response.js";

export async function getMe(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const data = await userService.getUserMe(userId);
  sendSuccess(res, data);
}

export async function getProfile(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const data = await userService.getUserProfile(userId);
  sendSuccess(res, data);
}

export async function updateProfile(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const body = getValidatedBody<UpdateUserProfileInput>(req);
  const data = await userService.updateUserProfile(userId, body);
  sendSuccess(res, data);
}

export async function getMcpConnection(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const configured = Boolean(env.MCP_SERVICE_TOKEN);
  const origin = `${req.protocol}://${req.get("host")}`;
  const connectorUrl = configured
    ? `${origin}/mcp/${env.MCP_SERVICE_TOKEN}/${userId}`
    : null;

  sendSuccess(res, {
    configured,
    userId,
    connectorUrl,
    tools: [
      "list_people",
      "list_medicines",
      "create_care_plan",
      "update_medicine",
      "add_appointment",
      "log_vitals",
      "get_adherence_report",
    ],
  });
}

