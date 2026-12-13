import type { Request, Response } from "express";
import type {
  CreateScheduleInput,
  UpdateScheduleInput,
} from "../schemas/schedule.schema.js";
import * as scheduleService from "../services/schedule.service.js";
import {
  getAuthUserId,
  getValidatedBody,
  getValidatedParams,
} from "../utils/request.js";
import { sendSuccess } from "../utils/response.js";

export async function createSchedule(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { medicineId } = getValidatedParams<{ medicineId: string }>(req);
  const body = getValidatedBody<CreateScheduleInput>(req);
  const data = await scheduleService.createSchedule(userId, medicineId, body);
  sendSuccess(res, data, 201);
}

export async function listSchedules(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { medicineId } = getValidatedParams<{ medicineId: string }>(req);
  const data = await scheduleService.listSchedules(userId, medicineId);
  sendSuccess(res, data);
}

export async function updateSchedule(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { scheduleId } = getValidatedParams<{ scheduleId: string }>(req);
  const body = getValidatedBody<UpdateScheduleInput>(req);
  const data = await scheduleService.updateSchedule(userId, scheduleId, body);
  sendSuccess(res, data);
}

export async function deleteSchedule(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { scheduleId } = getValidatedParams<{ scheduleId: string }>(req);
  const data = await scheduleService.deleteSchedule(userId, scheduleId);
  sendSuccess(res, data);
}

