import { describe, expect, it } from "vitest";
import {
  canonicalizeUploadRef,
  isAllowedUploadRef,
} from "../src/shared/security/uploadPath.js";

describe("upload path canonicalization", () => {
  it("strips signed query params from relative and absolute upload URLs", () => {
    expect(canonicalizeUploadRef("/uploads/clip.webm?exp=1&sig=abc")).toBe(
      "/uploads/clip.webm",
    );
    expect(
      canonicalizeUploadRef(
        "http://localhost:5000/uploads/photo.jpg?exp=99&sig=zz",
      ),
    ).toBe("/uploads/photo.jpg");
  });

  it("accepts signed upload URLs that production responses return", () => {
    expect(isAllowedUploadRef("/uploads/a.png?exp=1&sig=x")).toBe(true);
    expect(
      isAllowedUploadRef("https://cdn.example.com/uploads/a.png?exp=1&sig=x"),
    ).toBe(true);
    expect(isAllowedUploadRef("/etc/passwd")).toBe(false);
  });
});
