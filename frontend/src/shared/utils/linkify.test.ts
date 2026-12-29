import { describe, expect, it } from "vitest";
import { hrefForDetected, splitLinkedText, whatsappHref } from "./linkify";

describe("linkify", () => {
  it("turns http, www and WhatsApp URLs into tappable links", () => {
    expect(splitLinkedText("See https://akasavani.app/share?id=1 now")).toEqual([
      { type: "text", value: "See " },
      { type: "link", value: "https://akasavani.app/share?id=1", href: "https://akasavani.app/share?id=1" },
      { type: "text", value: " now" },
    ]);
    expect(hrefForDetected("www.example.com.")).toBe("https://www.example.com");
    expect(splitLinkedText("Chat wa.me/919848022338 please")[1]).toMatchObject({
      type: "link",
      href: "https://wa.me/919848022338",
    });
  });

  it("adds India country code for 10-digit WhatsApp numbers", () => {
    expect(whatsappHref("98480 22338")).toBe("https://wa.me/919848022338");
    expect(whatsappHref("+91 98480-22338")).toBe("https://wa.me/919848022338");
  });
});
