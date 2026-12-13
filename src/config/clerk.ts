import {
  clerkClient,
  clerkMiddleware,
  createClerkClient,
  getAuth,
} from "@clerk/express";
import { env } from "./env.js";

export function createConfiguredClerkClient() {
  return createClerkClient({
    ...(env.CLERK_SECRET_KEY ? { secretKey: env.CLERK_SECRET_KEY } : {}),
    ...(env.CLERK_PUBLISHABLE_KEY ? { publishableKey: env.CLERK_PUBLISHABLE_KEY } : {}),
    ...(env.CLERK_JWT_KEY ? { jwtKey: env.CLERK_JWT_KEY } : {}),
  });
}

export const clerk = env.CLERK_SECRET_KEY ? createConfiguredClerkClient() : clerkClient;

export function createClerkExpressMiddleware() {
  if (!env.CLERK_SECRET_KEY || !env.CLERK_PUBLISHABLE_KEY) {
    // Allow non-production startup/test suites to mount routes even before Clerk keys are populated;
    // protected routes still reject unauthenticated requests cleanly in authMiddleware.
    return (_req: unknown, _res: unknown, next: (err?: unknown) => void) => next();
  }
  return clerkMiddleware({
    clerkClient: clerk,
    publishableKey: env.CLERK_PUBLISHABLE_KEY,
    secretKey: env.CLERK_SECRET_KEY,
    ...(env.CLERK_JWT_KEY ? { jwtKey: env.CLERK_JWT_KEY } : {}),
  });
}

export { getAuth };

