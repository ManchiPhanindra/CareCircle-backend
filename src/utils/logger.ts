import pino from "pino";
import { env } from "../config/env.js";

const isDev = env.NODE_ENV === "development";

export const logger = pino({
  level: env.NODE_ENV === "test" ? "silent" : env.LOG_LEVEL,
  // Redact credentials, tokens, and any sensitive health/personal fields from logs.
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      'req.headers["x-mcp-token"]',
      "*.password",
      "*.token",
      "*.tokenHash",
      "*.secret",
      "*.apiKey",
      "*.notes",
      "*.instructions",
      "*.prescribedDose",
      "*.dose",
      "*.value",
      "*.systolic",
      "*.diastolic",
      "*.reason",
      "*.email",
      "*.phone",
    ],
    censor: "[REDACTED]",
  },
  ...(isDev
    ? {
        transport: {
          target: "pino-pretty",
          options: {
            colorize: true,
            translateTime: "SYS:standard",
            ignore: "pid,hostname",
          },
        },
      }
    : {}),
});

