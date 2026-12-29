import { describe, expect, it } from "vitest";
import { formatPercent, formatRate, ratioPercent } from "./percent";

describe("percent", () => {
  it("returns null when the whole is missing", () => {
    expect(ratioPercent(3, 0)).toBeNull();
    expect(formatPercent(3, 0)).toBe("—");
  });

  it("keeps one decimal for repeating shares and drops .0", () => {
    expect(formatPercent(2, 3)).toBe("66.7%");
    expect(formatPercent(1, 2)).toBe("50%");
    expect(formatPercent(1, 172)).toBe("0.6%");
    expect(formatRate(0)).toBe("0%");
  });

  it("does not invent a percent above the counted share", () => {
    expect(formatPercent(341, 349)).toBe("97.7%");
    expect(ratioPercent(2, 8)).toBe(25);
  });
});
