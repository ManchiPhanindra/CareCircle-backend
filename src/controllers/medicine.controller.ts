import type { Request, Response } from "express";
import type {
  CreateMedicineInput,
  UpdateMedicineInput,
} from "../schemas/medicine.schema.js";
import * as medicineService from "../services/medicine.service.js";
import {
  getAuthUserId,
  getValidatedBody,
  getValidatedParams,
} from "../utils/request.js";
import { sendSuccess } from "../utils/response.js";

export async function createMedicine(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const body = getValidatedBody<CreateMedicineInput>(req);
  const data = await medicineService.createMedicine(userId, personId, body);
  sendSuccess(res, data, 201);
}

export async function listMedicines(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const data = await medicineService.listMedicines(userId, personId);
  sendSuccess(res, data);
}

export async function getMedicine(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { medicineId } = getValidatedParams<{ medicineId: string }>(req);
  const data = await medicineService.getMedicineById(userId, medicineId);
  sendSuccess(res, data);
}

export async function updateMedicine(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { medicineId } = getValidatedParams<{ medicineId: string }>(req);
  const body = getValidatedBody<UpdateMedicineInput>(req);
  const data = await medicineService.updateMedicine(userId, medicineId, body);
  sendSuccess(res, data);
}

export async function deleteMedicine(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { medicineId } = getValidatedParams<{ medicineId: string }>(req);
  const data = await medicineService.deleteMedicine(userId, medicineId);
  sendSuccess(res, data);
}

