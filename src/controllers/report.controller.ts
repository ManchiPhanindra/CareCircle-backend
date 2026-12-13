import type { Request, Response } from "express";
import * as reportService from "../services/report.service.js";
import {
  getAuthUserId,
  getValidatedParams,
  getValidatedQuery,
} from "../utils/request.js";
import { sendSuccess } from "../utils/response.js";

export async function getAdherenceReport(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const query = getValidatedQuery<{
    from?: string | undefined;
    to?: string | undefined;
    days: number;
  }>(req);
  const data = await reportService.getAdherenceReport(personId, {
    userId,
    from: query.from,
    to: query.to,
    days: query.days,
  });
  sendSuccess(res, data);
}

export async function getWeeklyReport(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const data = await reportService.getAdherenceReport(personId, {
    userId,
    days: 7,
  });
  sendSuccess(res, data);
}

export async function getMonthlyReport(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const data = await reportService.getAdherenceReport(personId, {
    userId,
    days: 30,
  });
  sendSuccess(res, data);
}

export async function exportReport(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const query = getValidatedQuery<{
    from?: string | undefined;
    to?: string | undefined;
    days: number;
    format: "json" | "csv";
  }>(req);

  const exported = await reportService.exportAdherenceReport(userId, personId, query);
  res.setHeader("Content-Type", exported.contentType);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${exported.filename}"`,
  );
  res.status(200).send(exported.body);
}

