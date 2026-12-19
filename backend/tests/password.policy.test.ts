import { describe, expect, it } from "vitest";
import { PASSWORD_MAX, PASSWORD_MIN, passwordError } from "../src/shared/auth/password.js";

describe("password policy", () => {
  it("requires at least 8 characters and caps length", () => {
    expect(PASSWORD_MIN).toBe(8);
    expect(PASSWORD_MAX).toBeGreaterThanOrEqual(PASSWORD_MIN);
    expect(passwordError("short")).toMatch(/at least 8/);
    expect(passwordError("testpass123")).toBeNull();
    expect(passwordError("x".repeat(PASSWORD_MAX + 1))).toMatch(/at most/);
  });
});
