import { describe, expect, it } from "vitest";
import {
  appendKeysetDesc,
  decodeKeysetCursor,
  encodeKeysetCursor,
  pageResult,
  parseLimit,
} from "../src/shared/http/keysetCursor.js";

describe("keysetCursor", () => {
  it("round-trips encode/decode", () => {
    const raw = encodeKeysetCursor("2026-12-18T10:00:00.000Z", "abc123");
    expect(decodeKeysetCursor(raw)).toEqual({
      t: "2026-12-18T10:00:00.000Z",
      i: "abc123",
    });
  });

  it("rejects invalid cursors", () => {
    expect(decodeKeysetCursor("")).toBeNull();
    expect(decodeKeysetCursor("!!!")).toBeNull();
    expect(
      decodeKeysetCursor(
        Buffer.from(JSON.stringify({ t: "not-a-date", i: "x" }), "utf8").toString(
          "base64url",
        ),
      ),
    ).toBeNull();
  });

  it("clamps parseLimit", () => {
    expect(parseLimit("999", 20, 50)).toBe(50);
    expect(parseLimit("0", 20, 50)).toBe(1);
    expect(parseLimit("bad", 20, 50)).toBe(20);
  });

  it("builds DESC keyset SQL and params", () => {
    const params: unknown[] = ["district"];
    const cursor = decodeKeysetCursor(
      encodeKeysetCursor("2026-01-01T00:00:00.000Z", "id1"),
    );
    const sql = appendKeysetDesc("created_at", "id", cursor, params);
    expect(sql).toContain("created_at");
    expect(params).toHaveLength(3);
  });

  it("pageResult slices and sets nextCursor", () => {
    const rows = [
      { id: "1", createdAt: "2026-01-03T00:00:00.000Z" },
      { id: "2", createdAt: "2026-01-02T00:00:00.000Z" },
      { id: "3", createdAt: "2026-01-01T00:00:00.000Z" },
    ];
    const page = pageResult(rows, 2, (r) => r.createdAt);
    expect(page.items).toHaveLength(2);
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).toBeTruthy();
    expect(decodeKeysetCursor(page.nextCursor)?.i).toBe("2");
  });
});
