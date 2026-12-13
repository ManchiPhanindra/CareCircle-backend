import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";
import { ValidationError } from "../utils/errors.js";

export interface ValidationSchemas {
  body?: ZodType;
  params?: ZodType;
  query?: ZodType;
}

export function validate(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const validated: { body?: unknown; params?: unknown; query?: unknown } = {};
    const issues: Array<{ location: string; path: string; message: string }> = [];

    if (schemas.params) {
      const parsed = schemas.params.safeParse(req.params);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          issues.push({
            location: "params",
            path: issue.path.join("."),
            message: issue.message,
          });
        }
      } else {
        validated.params = parsed.data;
      }
    }

    if (schemas.query) {
      const parsed = schemas.query.safeParse(req.query);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          issues.push({
            location: "query",
            path: issue.path.join("."),
            message: issue.message,
          });
        }
      } else {
        validated.query = parsed.data;
      }
    }

    if (schemas.body) {
      const parsed = schemas.body.safeParse(req.body);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          issues.push({
            location: "body",
            path: issue.path.join("."),
            message: issue.message,
          });
        }
      } else {
        validated.body = parsed.data;
        req.body = parsed.data;
      }
    }

    if (issues.length > 0) {
      next(new ValidationError("Request validation failed", issues));
      return;
    }

    req.validated = validated;
    next();
  };
}

