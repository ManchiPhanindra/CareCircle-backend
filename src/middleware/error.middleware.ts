import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { env } from "../config/env.js";
import { AppError } from "../utils/errors.js";
import { logger } from "../utils/logger.js";
import type { ApiErrorResponse } from "../utils/response.js";

function mapPrismaError(err: unknown): AppError | null {
  if (
    typeof err !== "object" ||
    err === null ||
    !("code" in err) ||
    typeof (err as { code?: unknown }).code !== "string"
  ) {
    return null;
  }

  const prismaErr = err as { code: string; meta?: { target?: unknown } };
  switch (prismaErr.code) {
    case "P2002":
      return new AppError({
        statusCode: 409,
        code: "UNIQUE_CONSTRAINT_VIOLATION",
        message: "A record with this unique value already exists",
        details: prismaErr.meta?.target,
      });
    case "P2003":
      return new AppError({
        statusCode: 400,
        code: "FOREIGN_KEY_VIOLATION",
        message: "Referenced record does not exist",
      });
    case "P2025":
      return new AppError({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Requested record was not found",
      });
    default:
      return null;
  }
}

export function notFoundMiddleware(req: Request, _res: Response, next: NextFunction): void {
  next(
    new AppError({
      statusCode: 404,
      code: "ROUTE_NOT_FOUND",
      message: `Cannot ${req.method} ${req.originalUrl}`,
    }),
  );
}

export function errorMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = (res.locals["requestId"] as string | undefined) ?? req.requestId;

  if (err instanceof ZodError) {
    const payload: ApiErrorResponse = {
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details: err.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      ...(requestId !== undefined ? { requestId } : {}),
    };
    res.status(400).json(payload);
    return;
  }

  if (err instanceof AppError) {
    if (!err.isOperational || err.statusCode >= 500) {
      logger.error({ err, requestId, path: req.path, method: req.method }, "Application error");
    }
    const payload: ApiErrorResponse = {
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
      ...(requestId !== undefined ? { requestId } : {}),
    };
    res.status(err.statusCode).json(payload);
    return;
  }

  const mappedPrisma = mapPrismaError(err);
  if (mappedPrisma) {
    const payload: ApiErrorResponse = {
      success: false,
      error: {
        code: mappedPrisma.code,
        message: mappedPrisma.message,
        ...(mappedPrisma.details !== undefined ? { details: mappedPrisma.details } : {}),
      },
      ...(requestId !== undefined ? { requestId } : {}),
    };
    res.status(mappedPrisma.statusCode).json(payload);
    return;
  }

  // Handle malformed JSON payloads from express.json()
  if (
    typeof err === "object" &&
    err !== null &&
    "type" in err &&
    (err as { type?: unknown }).type === "entity.parse.failed"
  ) {
    const payload: ApiErrorResponse = {
      success: false,
      error: {
        code: "INVALID_JSON",
        message: "Malformed JSON request body",
      },
      ...(requestId !== undefined ? { requestId } : {}),
    };
    res.status(400).json(payload);
    return;
  }

  logger.error(
    {
      requestId,
      method: req.method,
      path: req.path,
      errorName: err instanceof Error ? err.name : typeof err,
      errorMessage: err instanceof Error ? err.message : "Unknown error",
    },
    "Unhandled server error",
  );

  const payload: ApiErrorResponse = {
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message:
        env.NODE_ENV === "development" && err instanceof Error
          ? err.message
          : "An unexpected internal error occurred",
    },
    ...(requestId !== undefined ? { requestId } : {}),
  };
  res.status(500).json(payload);
}

