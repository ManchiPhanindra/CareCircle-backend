import type { Request, Response } from "express";
import type { DoseStatus } from "../generated/prisma/client.js";
import * as doseService from "../services/dose.service.js";
import {
  getAuthUserId,
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
} from "../utils/request.js";
import { sendSuccess } from "../utils/response.js";

export async function getTodayDoses(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const data = await doseService.getTodayDoses(personId, userId);
  sendSuccess(res, data);
}

export async function listDoses(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const query = getValidatedQuery<{
    status?: DoseStatus | undefined;
    from?: string | undefined;
    to?: string | undefined;
    date?: string | undefined;
    medicineId?: string | undefined;
    limit: number;
    offset: number;
  }>(req);
  const data = await doseService.listDoses(userId, personId, query);
  sendSuccess(res, data);
}

export async function getDose(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { doseId } = getValidatedParams<{ doseId: string }>(req);
  const data = await doseService.getDoseById(userId, doseId);
  sendSuccess(res, data);
}

export async function confirmDose(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { doseId } = getValidatedParams<{ doseId: string }>(req);
  const body = getValidatedBody<{
    note?: string | null | undefined;
    confirmedAt?: string | undefined;
  }>(req);
  const data = await doseService.confirmDose(
    doseId,
    { type: "FAMILY_USER", actorId: userId, userId },
    body,
  );
  sendSuccess(res, data);
}

export async function skipDose(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { doseId } = getValidatedParams<{ doseId: string }>(req);
  const body = getValidatedBody<{ note?: string | null | undefined }>(req);
  const data = await doseService.skipDose(
    doseId,
    { type: "FAMILY_USER", actorId: userId, userId },
    body,
  );
  sendSuccess(res, data);
}

export async function getDoseHistory(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const query = getValidatedQuery<{
    from?: string | undefined;
    to?: string | undefined;
    medicineId?: string | undefined;
    limit: number;
    offset: number;
  }>(req);
  const data = await doseService.getDoseHistory(userId, personId, query);
  sendSuccess(res, data);
}

