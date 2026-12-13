import "dotenv/config";
import { z } from "zod";

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(4000),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    APP_BASE_URL: z.string().url().default("http://localhost:3000"),
    CORS_ORIGIN: z.string().default("http://localhost:3000"),

    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),

    CLERK_PUBLISHABLE_KEY: z.string().optional(),
    CLERK_SECRET_KEY: z.string().optional(),
    CLERK_JWT_KEY: z.string().optional(),

    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z
      .string()
      .min(3)
      .default("CareCircle <notifications@carecircle.example>"),

    TRIGGER_SECRET_KEY: z.string().optional(),
    TRIGGER_API_URL: z.string().url().default("https://api.trigger.dev"),

    MCP_SERVICE_TOKEN: z.string().min(16).optional(),

    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
    PARENT_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),
    DOSE_CONFIRMATION_GRACE_MINUTES: z.coerce
      .number()
      .int()
      .min(5)
      .max(180)
      .default(30),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production") {
      if (!data.CLERK_SECRET_KEY) {
        ctx.addIssue({
          code: "custom",
          path: ["CLERK_SECRET_KEY"],
          message: "CLERK_SECRET_KEY is required in production",
        });
      }
      if (!data.CLERK_PUBLISHABLE_KEY) {
        ctx.addIssue({
          code: "custom",
          path: ["CLERK_PUBLISHABLE_KEY"],
          message: "CLERK_PUBLISHABLE_KEY is required in production",
        });
      }
      if (!data.MCP_SERVICE_TOKEN) {
        ctx.addIssue({
          code: "custom",
          path: ["MCP_SERVICE_TOKEN"],
          message: "MCP_SERVICE_TOKEN is required in production",
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export function parseEnv(raw: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return result.data;
}

export const env: Env = parseEnv();

export function getCorsOrigins(): string[] {
  return env.CORS_ORIGIN.split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

