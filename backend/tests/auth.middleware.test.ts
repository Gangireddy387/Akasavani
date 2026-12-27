import { describe, expect, it } from "vitest";
import type { Response } from "express";
import {
  optionalAuth,
  requireAuth,
  signToken,
  type AuthRequest,
} from "../src/shared/middleware/auth.middleware.js";
import { _resetAccessDenylistForTests } from "../src/shared/security/accessDenylist.js";
import { createApp } from "../src/app.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { registerTestUser } from "./helpers/testUser.js";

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

const app = createApp();
const dbUp = await isDbAvailable(app);

describe("auth.middleware", () => {
  it.skipIf(!dbUp)("signToken + requireAuth accepts a valid bearer token", async () => {
    _resetAccessDenylistForTests();
    const session = await registerTestUser(app);
    const userId = String(session.user.id);
    const token = signToken(userId);
    const req = {
      headers: { authorization: `Bearer ${token}` },
      userId: undefined as string | undefined,
    } as AuthRequest;
    const res = mockRes();
    let nextCalled = false;
    await requireAuth(req, res, () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(true);
    expect(req.userId).toBe(userId);
    expect(res.statusCode).toBe(200);
  });

  it.skipIf(!dbUp)("requireAuth rejects a valid token for a deleted user", async () => {
    _resetAccessDenylistForTests();
    const req = {
      headers: { authorization: `Bearer ${signToken("missing-user-id")}` },
    } as AuthRequest;
    const res = mockRes();
    let nextCalled = false;
    await requireAuth(req, res, () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(false);
    expect(res.statusCode).toBe(401);
  });

  it("requireAuth rejects missing bearer", async () => {
    const req = { headers: {} } as AuthRequest;
    const res = mockRes();
    await requireAuth(req, res, () => undefined);
    expect(res.statusCode).toBe(401);
  });

  it("requireAuth rejects invalid token", async () => {
    const req = {
      headers: { authorization: "Bearer not-a-jwt" },
    } as AuthRequest;
    const res = mockRes();
    await requireAuth(req, res, () => undefined);
    expect(res.statusCode).toBe(401);
  });

  it("optionalAuth ignores bad tokens", async () => {
    const req = {
      headers: { authorization: "Bearer nope" },
      userId: undefined as string | undefined,
    } as AuthRequest;
    let nextCalled = false;
    await optionalAuth(req, mockRes(), () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(true);
    expect(req.userId).toBeUndefined();
  });
});