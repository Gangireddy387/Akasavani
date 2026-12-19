import { describe, expect, it } from "vitest";
import type { Response } from "express";
import {
  requireAuth,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  type AuthRequest,
} from "../src/shared/middleware/auth.middleware.js";
import { getRedis } from "../src/shared/cache/redis.js";
import {
  _resetAccessDenylistForTests,
  isAccessJtiRevoked,
  revokeAccessJti,
} from "../src/shared/security/accessDenylist.js";

function mockRes() {
  const res = {
    statusCode: 200,
    body: null as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res as unknown as Response & { statusCode: number; body: unknown };
}

describe("JWT access/refresh helpers", () => {
  it("signAccessToken includes jti and verifies", () => {
    const { token, jti } = signAccessToken("user-a");
    expect(jti.length).toBeGreaterThan(8);
    const claims = verifyAccessToken(token);
    expect(claims?.sub).toBe("user-a");
    expect(claims?.jti).toBe(jti);
    expect(claims?.typ).toBe("access");
  });

  it("signRefreshToken is refresh-only", () => {
    const { token } = signRefreshToken("user-b");
    expect(verifyAccessToken(token)).toBeNull();
    expect(verifyRefreshToken(token)?.sub).toBe("user-b");
  });
});

describe("access denylist", () => {
  it("revokes jti until TTL", async () => {
    _resetAccessDenylistForTests();
    await revokeAccessJti("jti-1", 30);
    expect(await isAccessJtiRevoked("jti-1")).toBe(true);
    expect(await isAccessJtiRevoked("jti-2")).toBe(false);
  });

  it("keeps a revoked jti after process memory is cleared when Redis is up", async () => {
    const redis = getRedis();
    if (!redis) return;
    const jti = `jti-redis-${Date.now()}`;
    await revokeAccessJti(jti, 30);
    _resetAccessDenylistForTests();
    try {
      expect(await isAccessJtiRevoked(jti)).toBe(true);
    } finally {
      try {
        await redis.del(`auth:deny:jti:${jti}`);
      } catch {
        /* ignore */
      }
    }
  });

  it("requireAuth rejects revoked access jti", async () => {
    _resetAccessDenylistForTests();
    const { token, jti } = signAccessToken("user-revoked");
    await revokeAccessJti(jti, 60);
    const req = {
      headers: { authorization: `Bearer ${token}` },
      userId: undefined as string | undefined,
    } as AuthRequest;
    const res = mockRes();
    let nextCalled = false;
    await requireAuth(req, res, () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(false);
    expect(res.statusCode).toBe(401);
  });
});