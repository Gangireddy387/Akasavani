import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { nanoid } from "nanoid";
import { env } from "../../config/env.js";
import { isAccessJtiRevoked } from "../security/accessDenylist.js";
import { isUserBanned } from "../auth/banned.js";
import {
  accountApprovalBody,
  getAccountStatus,
  isAccountApproved,
} from "../auth/accountApproval.js";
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

async function attachAuthenticatedUser(
  req: AuthRequest,
  res: Response,
  opts?: { allowPending?: boolean },
) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Unauthorized" });
    return false;
  }
  const raw = header.slice(7);
  const claims = verifyAccessToken(raw);
  if (!claims) {
    res.status(401).json({ error: "Invalid token" });
    return false;
  }
  try {
    if (await isAccessJtiRevoked(claims.jti)) {
      res.status(401).json({ error: "Token revoked" });
      return false;
    }
    if (!(await userStillExists(claims.sub))) {
      res.status(401).json(accountRemovedBody());
      return false;
    }
    if (await isUserBanned(claims.sub)) {
      res.status(403).json({ error: "This account is banned" });
      return false;
    }
    if (!opts?.allowPending) {
      const accountStatus = await getAccountStatus(claims.sub);
      if (!isAccountApproved(accountStatus)) {
        res.status(403).json(accountApprovalBody(accountStatus));
        return false;
      }
    }
    req.userId = claims.sub;
    req.accessJti = claims.jti;
    return true;
  } catch {
    res.status(401).json({ error: "Invalid token" });
    return false;
  }
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  if (await attachAuthenticatedUser(req, res)) next();
}

/** Signed-in pending/rejected accounts may only use a few self-service routes. */
export async function requireAuthAllowPending(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  if (await attachAuthenticatedUser(req, res, { allowPending: true })) next();
}

export async function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    const claims = verifyAccessToken(header.slice(7));
    if (
      claims &&
      !(await isAccessJtiRevoked(claims.jti)) &&
      (await userStillExists(claims.sub)) &&
      !(await isUserBanned(claims.sub)) &&
      isAccountApproved(await getAccountStatus(claims.sub))
    ) {
      req.userId = claims.sub;
      req.accessJti = claims.jti;
    }
  }
  next();
}