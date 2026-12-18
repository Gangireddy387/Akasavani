import { describe, expect, it } from "vitest";
import { trustBadgeLabel } from "./trustBadge";

describe("trustBadgeLabel", () => {
  it("returns verified for verified users", () => {
    const badge = trustBadgeLabel({ verified: true, trustScore: 10 });
    expect(badge.kind).toBe("verified");
    expect(badge.label).toBe("Verified");
  });

  it("returns verified at trust score 70+", () => {
    const badge = trustBadgeLabel({ verified: false, trustScore: 72 });
    expect(badge.kind).toBe("verified");
  });

  it("returns rising between 40 and 69", () => {
    const badge = trustBadgeLabel({ trustScore: 55 });
    expect(badge.kind).toBe("rising");
    expect(badge.label).toBe("Rising");
  });

  it("returns new below 40", () => {
    const badge = trustBadgeLabel({ trustScore: 12 });
    expect(badge.kind).toBe("new");
    expect(badge.label).toBe("New");
  });
});