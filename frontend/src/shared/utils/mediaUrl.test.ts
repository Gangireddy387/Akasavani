import { describe, expect, it } from "vitest";
import { isAllowedMediaUrl, resolveMediaUrl } from "./mediaUrl";

describe("mediaUrl", () => {
  it("allows /uploads paths", () => {
    expect(isAllowedMediaUrl("/uploads/photo.jpg")).toBe(true);
    expect(resolveMediaUrl("/uploads/photo.jpg")).toBe("/uploads/photo.jpg");
  });

  it("keeps local https upload URLs on the page origin path", () => {
    expect(resolveMediaUrl("https://localhost:3000/uploads/photo.jpg")).toBe(
      "/uploads/photo.jpg",
    );
  });

  it("allows blob and data image URLs", () => {
    expect(isAllowedMediaUrl("blob:https://example.com/uuid")).toBe(true);
    expect(isAllowedMediaUrl("data:image/png;base64,abc")).toBe(true);
  });

  it("rejects disallowed remote hosts", () => {
    expect(isAllowedMediaUrl("https://evil.example/steal.png")).toBe(false);
    expect(resolveMediaUrl("https://evil.example/steal.png")).toBe("");
  });

  it("returns empty for missing url", () => {
    expect(resolveMediaUrl(null)).toBe("");
    expect(resolveMediaUrl(undefined)).toBe("");
  });
});