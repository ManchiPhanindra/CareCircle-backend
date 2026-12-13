import type { Request, Response } from "express";
import type { AppointmentStatus } from "../generated/prisma/client.js";
import * as appointmentService from "../services/appointment.service.js";
import {
  getAuthUserId,
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
} from "../utils/request.js";
import { sendSuccess } from "../utils/response.js";

export async function createAppointment(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const body = getValidatedBody<{
    title: string;
    doctorName?: string | null | undefined;
    specialty?: string | null | undefined;
    location?: string | null | undefined;
    scheduledAt: string;
    timezone?: string | undefined;
    notes?: string | null | undefined;
  }>(req);
  const data = await appointmentService.createAppointment(userId, personId, body);
  sendSuccess(res, data, 201);
}

export async function listAppointments(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const query = getValidatedQuery<{
    status?: AppointmentStatus | undefined;
    upcomingOnly?: boolean | undefined;
  }>(req);
  const data = await appointmentService.listAppointments(userId, personId, query);
  sendSuccess(res, data);
}

export async function updateAppointment(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { appointmentId } = getValidatedParams<{ appointmentId: string }>(req);
  const body = getValidatedBody<{
    title?: string | undefined;
    doctorName?: string | null | undefined;
    specialty?: string | null | undefined;
    location?: string | null | undefined;
    scheduledAt?: string | undefined;
    timezone?: string | undefined;
    notes?: string | null | undefined;
    status?: AppointmentStatus | undefined;
  }>(req);
  const data = await appointmentService.updateAppointment(userId, appointmentId, body);
  sendSuccess(res, data);
}

export async function deleteAppointment(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { appointmentId } = getValidatedParams<{ appointmentId: string }>(req);
  const data = await appointmentService.deleteAppointment(userId, appointmentId);
  sendSuccess(res, data);
}

