import { neonConfig } from "@neondatabase/serverless";
import { PrismaNeon } from "@prisma/adapter-neon";
import ws from "ws";
import { PrismaClient } from "../generated/prisma/client.js";
import { env } from "./env.js";
import { logger } from "../utils/logger.js";

// Configure WebSocket constructor for Neon serverless pool in Node.js environments.
neonConfig.webSocketConstructor = ws;

declare global {
  var __carecirclePrisma: PrismaClient | undefined;
}

function createPrismaClient(): PrismaClient {
  const adapter = new PrismaNeon(
    { connectionString: env.DATABASE_URL },
    {
      onPoolError: (err) => {
        logger.error({ err }, "Neon PostgreSQL pool error");
      },
      onConnectionError: (err) => {
        logger.error({ err }, "Neon PostgreSQL connection error");
      },
    },
  );

  return new PrismaClient({
    adapter,
    log:
      env.NODE_ENV === "development"
        ? ["warn", "error"]
        : ["error"],
  });
}

export const prisma: PrismaClient =
  globalThis.__carecirclePrisma ?? createPrismaClient();

if (env.NODE_ENV !== "production") {
  globalThis.__carecirclePrisma = prisma;
}

export async function checkDatabaseConnection(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch (err) {
    logger.error({ err }, "Database connectivity check failed");
    return false;
  }
}

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}

