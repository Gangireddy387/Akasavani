import { describe, expect, it } from "vitest";
import { dict, t, tf } from "./translations";

describe("translations", () => {
  it("keeps Telugu and Hindi keys aligned with English", () => {
    const enKeys = Object.keys(dict.en).sort();
    expect(Object.keys(dict.te).sort()).toEqual(enKeys);
    expect(Object.keys(dict.hi).sort()).toEqual(enKeys);
  });

  it("interpolates placeholders", () => {
    expect(tf("en", "postedBy", { name: "Asha" })).toBe("Posted by Asha");
    expect(t("te", "login")).toBe("లాగిన్");
    expect(t("hi", "login")).toBe("साइन इन");
  });
});
