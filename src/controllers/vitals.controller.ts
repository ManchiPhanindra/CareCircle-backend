import type { Request, Response } from "express";
import type { VitalType } from "../generated/prisma/client.js";
import * as vitalsService from "../services/vitals.service.js";
import {
  getAuthUserId,
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
} from "../utils/request.js";
import { sendSuccess } from "../utils/response.js";

export async function createVitalRecord(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const body = getValidatedBody<{
    type: VitalType;
    valueText: string;
    numericValue?: number | null | undefined;
    secondaryValue?: number | null | undefined;
    unit: string;
    recordedAt?: string | undefined;
    timezone?: string | undefined;
    notes?: string | null | undefined;
  }>(req);
  const data = await vitalsService.createVitalRecord(userId, personId, body);
  sendSuccess(res, data, 201);
}

export async function listVitalRecords(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const query = getValidatedQuery<{
    type?: VitalType | undefined;
    from?: string | undefined;
    to?: string | undefined;
    limit: number;
  }>(req);
  const data = await vitalsService.listVitalRecords(userId, personId, query);
  sendSuccess(res, data);
}

