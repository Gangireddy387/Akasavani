import { describe, expect, it } from "vitest";
import { buildAppDeepPath, districtBrandLine } from "./whatsappShare";

describe("whatsappShare", () => {
  it("brands district and module together", () => {
    expect(districtBrandLine("YSR Kadapa", "job")).toBe("Akasavani · YSR Kadapa · Jobs");
    expect(districtBrandLine("YSR Kadapa")).toBe("Akasavani · YSR Kadapa");
    expect(districtBrandLine(null, "alert")).toBe("Akasavani · Alerts");
    expect(districtBrandLine()).toBe("Akasavani");
  });

  it("builds in-app deep paths for shared items", () => {
    expect(buildAppDeepPath({ module: "post", id: "p1", district: "YSR Kadapa" })).toBe(
      "/app?post=p1&d=YSR+Kadapa",
    );
    expect(buildAppDeepPath({ module: "event", id: "e1" })).toBe("/app/events?id=e1");
    expect(buildAppDeepPath({ module: "civic", id: "c1", district: "YSR Kadapa" })).toBe(
      "/app/civic?id=c1&d=YSR+Kadapa",
    );
  });
});
