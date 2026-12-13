import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { createClerkExpressMiddleware } from "./config/clerk.js";
import { checkDatabaseConnection } from "./config/database.js";
import { env, getCorsOrigins } from "./config/env.js";
import { registerSwaggerDocs } from "./config/swagger.js";
import { handleDirectMcpConnect } from "./controllers/mcp.controller.js";
import {
  errorMiddleware,
  notFoundMiddleware,
} from "./middleware/error.middleware.js";
import { apiRateLimiter } from "./middleware/rate-limit.middleware.js";
import { requestIdMiddleware } from "./middleware/request-id.middleware.js";
import { apiV1Router } from "./routes/index.js";
import { logger } from "./utils/logger.js";
import { sendSuccess } from "./utils/response.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);

  app.use(requestIdMiddleware);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:"],
        },
      },
    }),
  );

  const allowedOrigins = getCorsOrigins();
  const isAllowedCareCircleVercelOrigin = (origin: string) =>
    /^https:\/\/care-circle-frontend(-[a-z0-9-]+)?\.vercel\.app$/i.test(origin);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (
          !origin ||
          allowedOrigins.includes(origin) ||
          isAllowedCareCircleVercelOrigin(origin) ||
          env.NODE_ENV === "test"
        ) {
          callback(null, true);
          return;
        }
        callback(new Error("Origin not allowed by CORS"));
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: [
        "Content-Type",
        "Authorization",
        "X-Request-Id",
        "X-MCP-Token",
        "X-MCP-Actor-User-Id",
      ],
    }),
  );

  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as express.Request).requestId ?? "",
      customLogLevel: (_req, res, err) => {
        if (err || res.statusCode >= 500) return "error";
        if (res.statusCode >= 400) return "warn";
        return "info";
      },
    }),
  );

  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: false, limit: "1mb" }));

  app.use(apiRateLimiter);
  app.use(createClerkExpressMiddleware());

  const healthHandler = async (req: express.Request, res: express.Response) => {
    const checkDb = req.query["checkDb"] === "true";
    const dbOk = checkDb ? await checkDatabaseConnection() : undefined;
    sendSuccess(res, {
      status: dbOk === false ? "degraded" : "ok",
      service: "carecircle-backend",
      environment: env.NODE_ENV,
      ...(dbOk !== undefined ? { database: dbOk ? "connected" : "unreachable" } : {}),
      timestamp: new Date().toISOString(),
    });
  };

  app.get("/", (_req, res) => {
    sendSuccess(res, {
      service: "carecircle-backend",
      status: "running",
      health: "/health",
      docs: "/api/docs",
      apiBase: "/api/v1",
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/health", healthHandler);
  app.get("/api/v1/health", healthHandler);

  // Single-URL Streamable HTTP MCP connector endpoint (no Clerk cookie/header required)
  app.all("/mcp/:token/:userId", handleDirectMcpConnect);

  registerSwaggerDocs(app);

  app.use("/api/v1", apiV1Router);

  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
}
