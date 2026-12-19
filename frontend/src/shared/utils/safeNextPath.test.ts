import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safeNextPath";

describe("safeNextPath", () => {
  it("keeps in-app destinations", () => {
    expect(safeNextPath("/app/jobs")).toBe("/app/jobs");
    expect(safeNextPath("/app/civic?id=1")).toBe("/app/civic?id=1");
    expect(safeNextPath("/app")).toBe("/app");
  });

  it("rejects open redirects and auth pages", () => {
    expect(safeNextPath("https://evil.example")).toBe("/app");
    expect(safeNextPath("//evil.example")).toBe("/app");
    expect(safeNextPath("/login")).toBe("/app");
    expect(safeNextPath("/")).toBe("/app");
    expect(safeNextPath("")).toBe("/app");
  });
});
