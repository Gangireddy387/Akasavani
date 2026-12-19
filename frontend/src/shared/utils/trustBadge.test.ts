import { describe, expect, it } from "vitest";
import { localVoiceChip, trustBadgeLabel } from "./trustBadge";

describe("trustBadgeLabel", () => {
  it("returns verified only when an admin locked the badge", () => {
    const badge = trustBadgeLabel({
      verified: true,
      verifiedLocked: true,
      trustScore: 10,
    });
    expect(badge.kind).toBe("verified");
    expect(badge.label).toBe("Verified");
  });

  it("returns verified for admin roles", () => {
    const badge = trustBadgeLabel({ role: "admin", trustScore: 100 });
    expect(badge.kind).toBe("verified");
  });

  it("returns trusted at trust score 70+", () => {
    const badge = trustBadgeLabel({ verified: false, trustScore: 72 });
    expect(badge.kind).toBe("trusted");
    expect(badge.label).toBe("Trusted");
  });

  it("treats auto verified without a lock as trusted", () => {
    const badge = trustBadgeLabel({ verified: true, trustScore: 40 });
    expect(badge.kind).toBe("trusted");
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

describe("localVoiceChip", () => {
  it("shows Verified for admin-locked authors", () => {
    expect(
      localVoiceChip({ verifiedLocal: true, verified: true, verifiedLocked: true }),
    ).toBe("verified");
  });

  it("shows Local voice for high-trust posts", () => {
    expect(localVoiceChip({ verifiedLocal: true, verified: true })).toBe("localVoice");
  });

  it("hides the chip when the post is ordinary", () => {
    expect(localVoiceChip({ verifiedLocal: false })).toBeNull();
  });
});
