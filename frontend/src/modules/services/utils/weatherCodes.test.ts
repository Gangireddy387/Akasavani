import { describe, expect, it } from "vitest";
import { weatherKind } from "./weatherCodes";

describe("weatherKind", () => {
  it("groups WMO codes into display conditions", () => {
    expect(weatherKind(0)).toBe("clear");
    expect(weatherKind(2)).toBe("partlyCloudy");
    expect(weatherKind(3)).toBe("cloudy");
    expect(weatherKind(48)).toBe("fog");
    expect(weatherKind(53)).toBe("drizzle");
    expect(weatherKind(63)).toBe("rain");
    expect(weatherKind(81)).toBe("rain");
    expect(weatherKind(95)).toBe("thunder");
    expect(weatherKind(42)).toBe("cloudy");
  });
});
