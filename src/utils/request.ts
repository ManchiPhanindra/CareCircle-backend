import type { Request } from "express";
import { UnauthorizedError } from "./errors.js";

export function getAuthUserId(req: Request): string {
  if (!req.authContext?.userId) {
    throw new UnauthorizedError("Authentication required");
  }
  return req.authContext.userId;
}

export function getValidatedParams<T>(req: Request): T {
  return (req.validated?.params ?? req.params) as T;
}

export function getValidatedQuery<T>(req: Request): T {
  return (req.validated?.query ?? req.query) as T;
}

export function getValidatedBody<T>(req: Request): T {
  return (req.validated?.body ?? req.body) as T;
}

