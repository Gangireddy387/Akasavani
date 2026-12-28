import { describe, expect, it } from "vitest";
import { smallMediaUrl } from "./dataSaver";

describe("smallMediaUrl", () => {
  it("asks for the small twin of recompressed photos", () => {
    expect(smallMediaUrl("/uploads/img-abc123.webp")).toBe("/uploads/img-abc123.webp?size=sm");
    expect(smallMediaUrl("https://cdn.example.com/uploads/img-abc.webp?exp=1&sig=f")).toBe(
      "https://cdn.example.com/uploads/img-abc.webp?exp=1&sig=f&size=sm",
    );
  });

  it("leaves other media alone", () => {
    expect(smallMediaUrl("/uploads/media-abc.jpg")).toBe("/uploads/media-abc.jpg");
    expect(smallMediaUrl("/uploads/vid-abc.mp4")).toBe("/uploads/vid-abc.mp4");
    expect(smallMediaUrl("/uploads/img-abc.sm.webp")).toBe("/uploads/img-abc.sm.webp");
    expect(smallMediaUrl("blob:https://x/uuid")).toBe("blob:https://x/uuid");
    expect(smallMediaUrl("/uploads/img-abc.webp?size=sm")).toBe("/uploads/img-abc.webp?size=sm");
  });
});
