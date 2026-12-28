import { describe, expect, it } from "vitest";
import { dict, loadLocale, t, tf } from "./translations";
import { LOCALE_OPTIONS } from "./locales";
import { extra4 } from "./extra4";
import ta from "./locales/ta.json";
import kn from "./locales/kn.json";
import mr from "./locales/mr.json";
import bn from "./locales/bn.json";

const placeholders = (s: string) => (s.match(/\{[a-zA-Z0-9_]+\}/g) || []).sort().join(",");

describe("translations", () => {
  it("keeps Telugu and Hindi keys aligned with English", () => {
    const enKeys = Object.keys(dict.en).sort();
    expect(Object.keys(dict.te).sort()).toEqual(enKeys);
    expect(Object.keys(dict.hi).sort()).toEqual(enKeys);
  });

  it.each([
    ["ta", { ...ta, ...extra4.ta }],
    ["kn", { ...kn, ...extra4.kn }],
    ["mr", { ...mr, ...extra4.mr }],
    ["bn", { ...bn, ...extra4.bn }],
  ] as [string, Record<string, string>][])(
    "translates every key into %s with the same placeholders",
    (_code, table) => {
      const enKeys = Object.keys(dict.en).sort();
      expect(Object.keys(table).sort()).toEqual(enKeys);
      for (const [key, en] of Object.entries(dict.en)) {
        expect(table[key]?.trim(), key).toBeTruthy();
        expect(placeholders(table[key]), key).toBe(placeholders(en));
      }
    },
  );

  it("lists every locale in the picker", () => {
    expect(LOCALE_OPTIONS.map((o) => o.code)).toEqual(["en", "te", "hi", "ta", "kn", "mr", "bn"]);
  });

  it("falls back to English until a lazy locale loads", async () => {
    expect(t("ta", "login")).toBe(dict.en.login);
    await loadLocale("ta");
    expect(t("ta", "login")).toBe((ta as Record<string, string>).login);
  });

  it("interpolates placeholders", () => {
    expect(tf("en", "postedBy", { name: "Asha" })).toBe("Posted by Asha");
    expect(t("te", "login")).toBe("లాగిన్");
    expect(t("hi", "login")).toBe("साइन इन");
  });
});
