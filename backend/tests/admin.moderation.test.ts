import { describe, expect, it } from "vitest";
import { isManagerRole } from "../src/modules/admin/admin.moderation.service.js";

describe("admin.moderation.service RBAC", () => {
  it("allows admin and super_admin", () => {
    expect(isManagerRole("admin")).toBe(true);
    expect(isManagerRole("super_admin")).toBe(true);
  });

  it("denies citizen/reporter/politician", () => {
    expect(isManagerRole("citizen")).toBe(false);
    expect(isManagerRole("reporter")).toBe(false);
    expect(isManagerRole("politician")).toBe(false);
    expect(isManagerRole(undefined)).toBe(false);
  });
});
