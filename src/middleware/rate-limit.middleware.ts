import { rateLimit } from "express-rate-limit";
import { env } from "../config/env.js";

function rateLimitHandler(_req: unknown, res: { status: (code: number) => { json: (body: unknown) => void }; locals: Record<string, unknown> }): void {
  const requestId = res.locals["requestId"] as string | undefined;
  res.status(429).json({
    success: false,
    error: {
      code: "RATE_LIMIT_EXCEEDED",
      message: "Too many requests, please try again later",
    },
    ...(requestId !== undefined ? { requestId } : {}),
  });
}

export const apiRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test" || env.NODE_ENV === "development",
  handler: (req, res) => rateLimitHandler(req, res),
});

export const sensitiveRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: Math.max(20, Math.floor(env.RATE_LIMIT_MAX / 2)),
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test" || env.NODE_ENV === "development",
  handler: (req, res) => rateLimitHandler(req, res),
});

export const parentAccessRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.PARENT_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test" || env.NODE_ENV === "development",
  handler: (req, res) => rateLimitHandler(req, res),
});
