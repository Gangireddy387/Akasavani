import { describe, expect, it } from "vitest";
import type { LocalAd, Post } from "@/shared/types/models";
import { adCtaHref, injectSponsored } from "./sponsored";

const post = (id: string) => ({ id }) as Post;
const ad = (id: string, extra: Partial<LocalAd> = {}): LocalAd => ({
  id,
  businessName: "Shop",
  headline: "Fresh vegetables",
  body: "",
  imageUrl: null,
  ctaKind: "none",
  ctaValue: null,
  district: "Guntur",
  ...extra,
});

describe("injectSponsored", () => {
  it("places an ad after every fifth post and cycles ads", () => {
    const posts = Array.from({ length: 12 }, (_, i) => post(`p${i}`));
    const ids = injectSponsored(posts, [ad("a"), ad("b")]).map((p) => p.id);
    expect(ids).toEqual([
      "p0", "p1", "p2", "p3", "p4", "ad:a:0",
      "p5", "p6", "p7", "p8", "p9", "ad:b:1",
      "p10", "p11",
    ]);
  });

  it("leaves short feeds and feeds without ads alone, and never ends on an ad", () => {
    const four = Array.from({ length: 4 }, (_, i) => post(`p${i}`));
    expect(injectSponsored(four, [ad("a")])).toBe(four);
    const five = Array.from({ length: 5 }, (_, i) => post(`p${i}`));
    expect(injectSponsored(five, [ad("a")]).map((p) => p.id)).toEqual(five.map((p) => p.id));
    expect(injectSponsored(five, [])).toBe(five);
  });
});

describe("adCtaHref", () => {
  it("builds call, WhatsApp and web links", () => {
    expect(adCtaHref(ad("a", { ctaKind: "call", ctaValue: "+919848022338" }))).toBe("tel:+919848022338");
    expect(adCtaHref(ad("a", { ctaKind: "whatsapp", ctaValue: "+919848022338" }))).toBe(
      "https://wa.me/919848022338",
    );
    expect(adCtaHref(ad("a", { ctaKind: "link", ctaValue: "https://shop.in/" }))).toBe("https://shop.in/");
    expect(adCtaHref(ad("a"))).toBeNull();
  });
});
