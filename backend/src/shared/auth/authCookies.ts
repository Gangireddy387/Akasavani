import type { Request, Response } from "express";
import { env } from "../../config/env.js";
import { parseExpiresInToSec } from "../security/tokenTtl.js";

export const REFRESH_COOKIE = "akasavani_refresh";
export const REFRESH_HEADER = "x-akasavani-refresh";

export function readCookie(header: string | undefined, name: string): string {
  if (!header) return "";
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    if (trimmed.slice(0, eq) !== name) continue;
    try {
      return decodeURIComponent(trimmed.slice(eq + 1));
    } catch {
      return trimmed.slice(eq + 1);
    }
  }
  return "";
}

function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.isProd,
    sameSite: (env.isProd ? "none" : "lax") as "none" | "lax",
    path: "/api/auth",
    maxAge: parseExpiresInToSec(env.jwtRefreshExpiresIn) * 1000,
  };
}

export function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE, token, refreshCookieOptions());
}

export function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: (env.isProd ? "none" : "lax") as "none" | "lax",
    path: "/api/auth",
  });
}

export function readRefreshCookie(req: Request): string {
  return readCookie(req.headers.cookie, REFRESH_COOKIE).trim();
}

/** Cookie-only refresh must send a custom header so a cross-site form cannot rotate the session. */
export function cookieRefreshAllowed(req: Request): boolean {
  return String(req.headers[REFRESH_HEADER] || "") === "1";
}
