import { describe, expect, it } from "vitest";
import {
  compareRanked,
  parseFeedMode,
  sanitizeFtsQuery,
  scoreFeedItem,
  type RankContext,
} from "../src/modules/feed/feedRank.js";

const baseCtx = (): RankContext => ({
  asOfMs: Date.parse("2026-12-19T12:00:00.000Z"),
  village: "Test Village",
  mandal: "Kadapa",
  followed: new Set(["followed-author"]),
  viewed: new Set(["seen-post"]),
  viewerId: "viewer",
});

describe("feed ranking", () => {
  it("defaults unknown modes to forYou", () => {
    expect(parseFeedMode(undefined)).toBe("forYou");
    expect(parseFeedMode("latest")).toBe("latest");
    expect(parseFeedMode("following")).toBe("following");
  });

  it("ranks followed village posts above a newer stranger post", () => {
    const ctx = baseCtx();
    const followed = {
      id: "followed-post",
      authorId: "followed-author",
      title: "Village water update",
      body: "Pipes repaired",
      createdAt: "2026-12-19T11:00:00.000Z",
      location: { village: "Test Village", mandal: "Kadapa" },
      likeCount: 2,
    };
    const stranger = {
      id: "stranger-post",
      authorId: "other",
      title: "Just posted",
      body: "Hello",
      createdAt: "2026-12-19T11:58:00.000Z",
      location: { village: "Other Village", mandal: "Other" },
      likeCount: 0,
    };
    expect(scoreFeedItem(followed, ctx)).toBeGreaterThan(scoreFeedItem(stranger, ctx));
    expect(compareRanked(followed, stranger, ctx)).toBeLessThan(0);
  });

  it("penalizes posts the viewer already opened", () => {
    const ctx = baseCtx();
    const fresh = {
      id: "new-post",
      authorId: "other",
      createdAt: "2026-12-19T11:50:00.000Z",
      location: { village: "Test Village", mandal: "Kadapa" },
    };
    const seen = { ...fresh, id: "seen-post" };
    expect(scoreFeedItem(fresh, ctx)).toBeGreaterThan(scoreFeedItem(seen, ctx));
  });

  it("strips punctuation before full-text search", () => {
    expect(sanitizeFtsQuery("  kadapa!!! market  ")).toBe("kadapa market");
  });
});
