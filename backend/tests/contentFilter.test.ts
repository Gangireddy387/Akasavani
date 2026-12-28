import { describe, expect, it } from "vitest";
import { SPAM_HOLD_SCORE, assessSpam, findAbuse } from "../src/modules/moderation/contentFilter.js";

describe("findAbuse", () => {
  it("catches common disguises", () => {
    expect(findAbuse("you are a F*U*C*K*E*R")).toContain("fucker");
    expect(findAbuse("f u c k this road")).toContain("fuck");
    expect(findAbuse("what a fuuuuck")).toContain("fuck");
    expect(findAbuse("b1tch")).toContain("bitch");
    expect(findAbuse("CHUTIYA")).toContain("chutiya");
    expect(findAbuse("fu\u200Bck")).toContain("fuck");
  });

  it("catches native-script abuse with suffixes", () => {
    expect(findAbuse("వాడు లంజకొడుకు")).toHaveLength(1);
    expect(findAbuse("साला चूतिया है")).toHaveLength(1);
  });

  it("leaves everyday local words alone", () => {
    for (const text of [
      "BC welfare hostel admissions open",
      "MC office closed on Monday",
      "Chodavaram market prices",
      "chod do yaar, kal milte hain",
      "Dengue cases rising in Guntur",
      "Supriya Sule visits Baramati",
      "Maggi stock at the kirana",
      "New chudi shop near bus stand",
      "Reading Dickens at the library",
      "Scunthorpe and Essex",
    ]) {
      expect(findAbuse(text), text).toEqual([]);
    }
  });
});

describe("assessSpam", () => {
  it("does not flag an ordinary local post", () => {
    const res = assessSpam("Water supply cut tomorrow in Brodipet from 6am to 2pm. Call 9848022338 for tanker.");
    expect(res.score).toBeLessThan(SPAM_HOLD_SCORE);
  });

  it("holds scam promotions", () => {
    const res = assessSpam(
      "EARN MONEY FROM HOME!!! Work from home, 100% guaranteed income. Click here https://x.top/a https://y.xyz/b https://z.club/c",
    );
    expect(res.score).toBeGreaterThanOrEqual(SPAM_HOLD_SCORE);
    expect(res.signals).toEqual(expect.arrayContaining(["links", "spam_phrase"]));
  });

  it("notices shouting and repeated characters", () => {
    const res = assessSpam("BUY NOW CHEAPEST PRICES IN THE DISTRICT!!!!!!!!!!");
    expect(res.signals).toEqual(expect.arrayContaining(["shouting", "repeated_chars"]));
  });

  it("weighs links from brand-new accounts", () => {
    const text = "Best offers at bit.ly/deal crypto";
    expect(assessSpam(text, { accountAgeHours: 500 }).score).toBeLessThan(SPAM_HOLD_SCORE);
    expect(assessSpam(text, { accountAgeHours: 1 }).score).toBeGreaterThanOrEqual(SPAM_HOLD_SCORE);
  });
});
