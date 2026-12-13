import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { clerk, getAuth } from "../config/clerk.js";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { ForbiddenError, UnauthorizedError } from "../utils/errors.js";

async function syncUserFromClerk(clerkUserId: string) {
  const existing = await prisma.user.findUnique({
    where: { clerkUserId },
  });
  if (existing) {
    return existing;
  }

  let email = `${clerkUserId}@users.clerk.local`;
  let firstName: string | null = null;
  let lastName: string | null = null;

  if (env.CLERK_SECRET_KEY) {
    try {
      const clerkUser = await clerk.users.getUser(clerkUserId);
      const primaryEmail =
        clerkUser.emailAddresses.find(
          (e) => e.id === clerkUser.primaryEmailAddressId,
        )?.emailAddress ?? clerkUser.emailAddresses[0]?.emailAddress;
      if (primaryEmail) {
        email = primaryEmail;
      }
      firstName = clerkUser.firstName ?? null;
      lastName = clerkUser.lastName ?? null;
    } catch {
      // Fallback to placeholder email if Clerk user lookup is unavailable
    }
  }

  return prisma.user.upsert({
    where: { clerkUserId },
    update: {},
    create: {
      clerkUserId,
      email,
      firstName,
      lastName,
    },
  });
}

export async function requireAuthMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuth(req);
    const clerkUserId = auth?.userId;
    if (!clerkUserId) {
      next(new UnauthorizedError("Valid Clerk session token is required"));
      return;
    }

    const user = await syncUserFromClerk(clerkUserId);
    req.authContext = {
      clerkUserId: user.clerkUserId,
      userId: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function hashParentToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}

export function requireParentTokenScope(requiredScope: string) {
  return async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const rawToken = req.params["token"];
      if (!rawToken || typeof rawToken !== "string" || rawToken.length < 16) {
        next(new UnauthorizedError("Invalid parent access link"));
        return;
      }

      const tokenHash = hashParentToken(rawToken);
      const tokenRecord = await prisma.parentAccessToken.findUnique({
        where: { tokenHash },
        include: { person: true },
      });

      if (!tokenRecord || tokenRecord.person.archivedAt !== null) {
        next(new UnauthorizedError("Parent access link is invalid"));
        return;
      }

      if (tokenRecord.revokedAt !== null) {
        next(new UnauthorizedError("Parent access link has been revoked"));
        return;
      }

      if (tokenRecord.expiresAt.getTime() <= Date.now()) {
        next(new UnauthorizedError("Parent access link has expired"));
        return;
      }

      if (!tokenRecord.scopes.includes(requiredScope)) {
        next(
          new ForbiddenError(
            "This parent access link does not permit the requested action",
          ),
        );
        return;
      }

      // Best-effort lastUsedAt update without failing request
      await prisma.parentAccessToken.update({
        where: { id: tokenRecord.id },
        data: { lastUsedAt: new Date() },
      });

      req.parentContext = {
        tokenId: tokenRecord.id,
        personId: tokenRecord.personId,
        scopes: tokenRecord.scopes,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

