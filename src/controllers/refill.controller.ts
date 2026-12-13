import type { Request, Response } from "express";
import * as refillService from "../services/refill.service.js";
import {
  getAuthUserId,
  getValidatedBody,
  getValidatedParams,
} from "../utils/request.js";
import { sendSuccess } from "../utils/response.js";

export async function createRefill(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { medicineId } = getValidatedParams<{ medicineId: string }>(req);
  const body = getValidatedBody<{
    quantityRemaining: number;
    unit: string;
    lowStockThreshold: number;
    prescriptionRefillsLeft?: number | null | undefined;
    lastRefilledAt?: string | null | undefined;
    nextRefillDueAt?: string | null | undefined;
    notes?: string | null | undefined;
  }>(req);
  const data = await refillService.createRefillTracking(userId, medicineId, body);
  sendSuccess(res, data, 201);
}

export async function listPersonRefills(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const data = await refillService.listPersonRefills(userId, personId);
  sendSuccess(res, data);
}

export async function updateRefill(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { refillId } = getValidatedParams<{ refillId: string }>(req);
  const body = getValidatedBody<{
    quantityRemaining?: number | undefined;
    unit?: string | undefined;
    lowStockThreshold?: number | undefined;
    prescriptionRefillsLeft?: number | null | undefined;
    lastRefilledAt?: string | null | undefined;
    nextRefillDueAt?: string | null | undefined;
    notes?: string | null | undefined;
  }>(req);
  const data = await refillService.updateRefillTracking(userId, refillId, body);
  sendSuccess(res, data);
}

