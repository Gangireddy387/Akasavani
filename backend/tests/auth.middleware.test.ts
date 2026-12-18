import { describe, expect, it } from "vitest";
import type { Response } from "express";
import {
  optionalAuth,
  requireAuth,
  signToken,
  type AuthRequest,
} from "../src/shared/middleware/auth.middleware.js";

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

describe("auth.middleware", () => {
  it("signToken + requireAuth accepts a valid bearer token", () => {
    const token = signToken("user-1");
    const req = {
      headers: { authorization: `Bearer ${token}` },
      userId: undefined as string | undefined,
    } as AuthRequest;
    const res = mockRes();
    let nextCalled = false;
    requireAuth(req, res, () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(true);
    expect(req.userId).toBe("user-1");
    expect(res.statusCode).toBe(200);
  });

  it("requireAuth rejects missing bearer", () => {
    const req = { headers: {} } as AuthRequest;
    const res = mockRes();
    requireAuth(req, res, () => undefined);
    expect(res.statusCode).toBe(401);
  });

  it("requireAuth rejects invalid token", () => {
    const req = {
      headers: { authorization: "Bearer not-a-jwt" },
    } as AuthRequest;
    const res = mockRes();
    requireAuth(req, res, () => undefined);
    expect(res.statusCode).toBe(401);
  });

  it("optionalAuth ignores bad tokens", () => {
    const req = {
      headers: { authorization: "Bearer nope" },
      userId: undefined as string | undefined,
    } as AuthRequest;
    let nextCalled = false;
    optionalAuth(req, mockRes(), () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(true);
    expect(req.userId).toBeUndefined();
  });
});
