export interface AuthContext {
  clerkUserId: string;
  userId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
}

export interface ParentTokenContext {
  tokenId: string;
  personId: string;
  scopes: string[];
}

export interface ValidatedRequestData {
  body?: unknown;
  params?: unknown;
  query?: unknown;
}

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      authContext?: AuthContext;
      parentContext?: ParentTokenContext;
      validated?: ValidatedRequestData;
    }
  }
}

export {};

