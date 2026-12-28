import { describe, expect, it } from "vitest";
import { bcp47, speechLocale } from "./speech";

describe("speechLocale", () => {
  it("detects the script of the text", () => {
    expect(speechLocale("గుంటూరులో వర్షం")).toBe("te");
    expect(speechLocale("சென்னையில் மழை")).toBe("ta");
    expect(speechLocale("ಬೆಂಗಳೂರಿನಲ್ಲಿ ಮಳೆ")).toBe("kn");
    expect(speechLocale("কলকাতায় বৃষ্টি")).toBe("bn");
    expect(speechLocale("Rain in Guntur")).toBe("en");
  });

  it("uses the post language to split Hindi and Marathi", () => {
    expect(speechLocale("पुण्यात पाऊस")).toBe("hi");
    expect(speechLocale("पुण्यात पाऊस", "mr")).toBe("mr");
  });

  it("follows the dominant script in mixed text", () => {
    expect(speechLocale("Guntur: గుంటూరులో భారీ వర్షం")).toBe("te");
    expect(bcp47("kn")).toBe("kn-IN");
  });
});
