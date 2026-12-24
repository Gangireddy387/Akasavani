import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { nanoid } from "nanoid";
import { env } from "../../config/env.js";
import { isAccessJtiRevoked } from "../security/accessDenylist.js";
import { isUserBanned } from "../auth/banned.js";
import { accountRemovedBody, userStillExists } from "../../modules/auth/removedAccounts.js";
import { parseExpiresInToSec } from "../security/tokenTtl.js";

export interface AuthRequest extends Request {
  userId?: string;
  accessJti?: string;
}

export type TokenClaims = {
  sub: string;
  jti: string;
  typ: "access" | "refresh";
};

const secret = () => env.jwtSecret;

const accessTtlSec = () => parseExpiresInToSec(env.jwtAccessExpiresIn);
const refreshTtlSec = () => parseExpiresInToSec(env.jwtRefreshExpiresIn);

export function signAccessToken(userId: string): { token: string; jti: string; expiresAt: Date } {
  const jti = nanoid();
  const token = jwt.sign({ sub: userId, jti, typ: "access" satisfies TokenClaims["typ"] }, secret(), {
    expiresIn: env.jwtAccessExpiresIn as jwt.SignOptions["expiresIn"],
  });
  const expiresAt = new Date(Date.now() + accessTtlSec() * 1000);
  return { token, jti, expiresAt };
}

export function signRefreshToken(userId: string): { token: string; jti: string; expiresAt: Date } {
  const jti = nanoid();
  const token = jwt.sign({ sub: userId, jti, typ: "refresh" satisfies TokenClaims["typ"] }, secret(), {
    expiresIn: env.jwtRefreshExpiresIn as jwt.SignOptions["expiresIn"],
  });
  const expiresAt = new Date(Date.now() + refreshTtlSec() * 1000);
  return { token, jti, expiresAt };
}

/** @deprecated Use signAccessToken — kept for tests and backward compatibility */
export function signToken(userId: string): string {
  return signAccessToken(userId).token;
}

export function verifyAccessToken(token: string): TokenClaims | null {
  try {
    const payload = jwt.verify(token, secret()) as TokenClaims & { typ?: string };
    if (payload.typ && payload.typ !== "access") return null;
    if (!payload.sub || !payload.jti) return null;
    return { sub: payload.sub, jti: payload.jti, typ: "access" };
  } catch {
    return null;
  }
}

export function verifyRefreshToken(token: string): TokenClaims | null {
  try {
    const payload = jwt.verify(token, secret()) as TokenClaims & { typ?: string };
    if (payload.typ !== "refresh") return null;
    if (!payload.sub || !payload.jti) return null;
    return { sub: payload.sub, jti: payload.jti, typ: "refresh" };
  } catch {
    return null;
  }
}

/** Remaining TTL (seconds) for a raw bearer token — used on logout denylist. */
export function accessTokenRemainingSec(token: string): number {
  try {
    const decoded = jwt.decode(token) as { exp?: number } | null;
    if (!decoded?.exp) return accessTtlSec();
    return Math.max(1, decoded.exp - Math.floor(Date.now() / 1000));
  } catch {
    return accessTtlSec();
  }
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const raw = header.slice(7);
  const claims = verifyAccessToken(raw);
  if (!claims) {
    return res.status(401).json({ error: "Invalid token" });
  }
  try {
    if (await isAccessJtiRevoked(claims.jti)) {
      return res.status(401).json({ error: "Token revoked" });
    }
    if (!(await userStillExists(claims.sub))) {
      return res.status(401).json(accountRemovedBody());
    }
    if (await isUserBanned(claims.sub)) {
      return res.status(403).json({ error: "This account is banned" });
    }
    req.userId = claims.sub;
    req.accessJti = claims.jti;
    next();
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }
}

export async function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    const claims = verifyAccessToken(header.slice(7));
    if (
      claims &&
      !(await isAccessJtiRevoked(claims.jti)) &&
      (await userStillExists(claims.sub)) &&
      !(await isUserBanned(claims.sub))
    ) {
      req.userId = claims.sub;
      req.accessJti = claims.jti;
    }
  }
  next();
}