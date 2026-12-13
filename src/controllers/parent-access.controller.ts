import type { Request, Response } from "express";
import * as parentAccessService from "../services/parent-access.service.js";
import * as doseService from "../services/dose.service.js";
import { UnauthorizedError } from "../utils/errors.js";
import {
  getAuthUserId,
  getValidatedBody,
  getValidatedParams,
} from "../utils/request.js";
import { sendSuccess } from "../utils/response.js";

function getParentContext(req: Request) {
  if (!req.parentContext) {
    throw new UnauthorizedError("Invalid parent access session");
  }
  return req.parentContext;
}

export async function createParentAccess(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const body = getValidatedBody<{
    label?: string | null | undefined;
    expiresInHours: number;
    scopes: string[];
  }>(req);
  const data = await parentAccessService.createParentAccessToken(
    userId,
    personId,
    body,
  );
  sendSuccess(res, data, 201);
}

export async function revokeParentAccess(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId, tokenId } = getValidatedParams<{
    personId: string;
    tokenId: string;
  }>(req);
  const data = await parentAccessService.revokeParentAccessToken(
    userId,
    personId,
    tokenId,
  );
  sendSuccess(res, data);
}

export async function getParentOverview(req: Request, res: Response): Promise<void> {
  const { personId, scopes } = getParentContext(req);
  const data = await parentAccessService.getParentOverview(personId, scopes);
  sendSuccess(res, data);
}

export async function getParentTodayDoses(req: Request, res: Response): Promise<void> {
  const { personId } = getParentContext(req);
  const data = await doseService.getTodayDoses(personId);
  sendSuccess(res, data);
}

export async function parentConfirmDose(req: Request, res: Response): Promise<void> {
  const { personId, tokenId } = getParentContext(req);
  const { doseId } = getValidatedParams<{ doseId: string }>(req);
  const body = getValidatedBody<{
    note?: string | null | undefined;
    confirmedAt?: string | undefined;
  }>(req);
  const data = await parentAccessService.parentConfirmDose(
    personId,
    tokenId,
    doseId,
    body,
  );
  sendSuccess(res, data);
}

export async function parentSkipDose(req: Request, res: Response): Promise<void> {
  const { personId, tokenId } = getParentContext(req);
  const { doseId } = getValidatedParams<{ doseId: string }>(req);
  const body = getValidatedBody<{ note?: string | null | undefined }>(req);
  const data = await parentAccessService.parentSkipDose(
    personId,
    tokenId,
    doseId,
    body,
  );
  sendSuccess(res, data);
}

