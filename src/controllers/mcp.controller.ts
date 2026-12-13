import crypto from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { NextFunction, Request, Response } from "express";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { createCareCircleMcpServer } from "../mcp/server.js";
import * as mcpService from "../services/mcp.service.js";
import { ForbiddenError, UnauthorizedError } from "../utils/errors.js";
import { sendSuccess } from "../utils/response.js";

function timingSafeMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function requireMcpAuthMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const expectedToken = env.MCP_SERVICE_TOKEN;
    if (!expectedToken) {
      next(new ForbiddenError("MCP service interface is not configured"));
      return;
    }

    const headerToken =
      req.header("x-mcp-token") ??
      (req.header("authorization")?.startsWith("Bearer ")
        ? req.header("authorization")?.slice(7).trim()
        : undefined);

    if (!headerToken || !timingSafeMatch(headerToken, expectedToken)) {
      next(new UnauthorizedError("Invalid MCP service credentials"));
      return;
    }

    const actorIdOrClerkId = req.header("x-mcp-actor-user-id");
    if (!actorIdOrClerkId) {
      next(new UnauthorizedError("X-MCP-Actor-User-Id header is required"));
      return;
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [{ id: actorIdOrClerkId }, { clerkUserId: actorIdOrClerkId }],
      },
    });
    if (!user) {
      next(new UnauthorizedError("Authenticated CareCircle acting user not found"));
      return;
    }

    res.locals["mcpActorUserId"] = user.id;
    next();
  } catch (err) {
    next(err);
  }
}

function getMcpActorUserId(res: Response): string {
  const actorUserId = res.locals["mcpActorUserId"];
  if (typeof actorUserId !== "string" || !actorUserId) {
    throw new UnauthorizedError("MCP acting user is missing");
  }
  return actorUserId;
}

export async function invokeListPeople(_req: Request, res: Response): Promise<void> {
  const data = await mcpService.mcpListPeople(getMcpActorUserId(res), {});
  sendSuccess(res, data);
}

export async function invokeListMedicines(req: Request, res: Response): Promise<void> {
  const data = await mcpService.mcpListMedicines(getMcpActorUserId(res), req.body);
  sendSuccess(res, data);
}

export async function invokeCreateCarePlan(req: Request, res: Response): Promise<void> {
  const data = await mcpService.mcpCreateCarePlan(getMcpActorUserId(res), req.body);
  sendSuccess(res, data, 201);
}

export async function invokeUpdateMedicine(req: Request, res: Response): Promise<void> {
  const data = await mcpService.mcpUpdateMedicine(getMcpActorUserId(res), req.body);
  sendSuccess(res, data);
}

export async function invokeAddAppointment(req: Request, res: Response): Promise<void> {
  const data = await mcpService.mcpAddAppointment(getMcpActorUserId(res), req.body);
  sendSuccess(res, data, 201);
}

export async function invokeLogVitals(req: Request, res: Response): Promise<void> {
  const data = await mcpService.mcpLogVitals(getMcpActorUserId(res), req.body);
  sendSuccess(res, data, 201);
}

export async function invokeGetAdherenceReport(req: Request, res: Response): Promise<void> {
  const data = await mcpService.mcpGetAdherenceReport(getMcpActorUserId(res), req.body);
  sendSuccess(res, data);
}

export async function handleMcpRpc(req: Request, res: Response): Promise<void> {
  const actorUserId = getMcpActorUserId(res);
  const server = createCareCircleMcpServer(actorUserId);
  const transport = new StreamableHTTPServerTransport();

  res.on("close", () => {
    void transport.close();
    void server.close();
  });

  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}

/**
 * Single-URL Streamable HTTP MCP endpoint for Claude.ai / Claude Desktop custom connectors:
 *   https://<host>/mcp/<MCP_SERVICE_TOKEN>/<USER_ID_OR_CLERK_ID>
 */
export async function handleDirectMcpConnect(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const expectedToken = env.MCP_SERVICE_TOKEN;
    if (!expectedToken) {
      next(new ForbiddenError("MCP service interface is not configured"));
      return;
    }

    const tokenParam = req.params["token"];
    const userIdParam = req.params["userId"];
    if (!tokenParam || typeof tokenParam !== "string" || !timingSafeMatch(tokenParam, expectedToken)) {
      next(new UnauthorizedError("Invalid MCP access token"));
      return;
    }

    if (!userIdParam || typeof userIdParam !== "string") {
      next(new UnauthorizedError("MCP user identifier is required"));
      return;
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [{ id: userIdParam }, { clerkUserId: userIdParam }],
      },
    });
    if (!user) {
      next(new UnauthorizedError("Authenticated CareCircle acting user not found"));
      return;
    }

    res.locals["mcpActorUserId"] = user.id;
    await handleMcpRpc(req, res);
  } catch (err) {
    next(err);
  }
}
