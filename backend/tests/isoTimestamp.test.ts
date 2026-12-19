import { describe, expect, it } from "vitest";
import { toIsoTimestamp } from "../src/shared/time/isoTimestamp.js";
import { decodeKeysetCursor, encodeKeysetCursor } from "../src/shared/http/keysetCursor.js";

describe("iso timestamps for cursors", () => {
  it("keeps milliseconds from Date values", () => {
    const at = new Date("2026-12-19T07:36:51.541Z");
    expect(toIsoTimestamp(at)).toBe("2026-12-19T07:36:51.541Z");
    const cursor = encodeKeysetCursor(at, "job-1");
    expect(decodeKeysetCursor(cursor)?.t).toBe("2026-12-19T07:36:51.541Z");
  });
});
