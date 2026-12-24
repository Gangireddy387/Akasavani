import { describe, expect, it } from "vitest";
import {
  claimedMimeMatches,
  mediaSniffAllowed,
  sniffUpload,
} from "../src/shared/security/fileMagic.js";

describe("upload magic bytes", () => {
  it("detects common image headers and rejects HTML posing as JPEG", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
    const html = Buffer.from("<html><script>alert(1)</script></html>");

    expect(sniffUpload(jpeg)?.mime).toBe("image/jpeg");
    expect(sniffUpload(png)?.mime).toBe("image/png");
    expect(mediaSniffAllowed(sniffUpload(html))).toBe(false);
    expect(claimedMimeMatches("image/jpeg", sniffUpload(jpeg)!)).toBe(true);
    expect(claimedMimeMatches("image/jpeg", sniffUpload(png)!)).toBe(false);
  });

  it("accepts recorder mime types that include codec parameters", () => {
    const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x00, 0x00]);
    expect(claimedMimeMatches("video/webm;codecs=vp9,opus", sniffUpload(webm)!)).toBe(true);
    expect(claimedMimeMatches("video/x-matroska", sniffUpload(webm)!)).toBe(true);
  });
});
