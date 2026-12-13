import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";

export function requestIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const headerId = req.header("x-request-id");
  const requestId =
    headerId && /^[a-zA-Z0-9_-]{8,64}$/.test(headerId)
      ? headerId
      : crypto.randomUUID();

  req.requestId = requestId;
  res.locals["requestId"] = requestId;
  res.setHeader("X-Request-Id", requestId);
  next();
}

