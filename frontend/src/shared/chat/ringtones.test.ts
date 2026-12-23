import { describe, expect, it } from "vitest";
import { RINGTONE_IDS, normalizeRingtone, ringtoneLengthMs, ringtoneLoopMs } from "./ringtones";

describe("ringtones", () => {
  it("falls back to classic for retired or missing tones", () => {
    expect(normalizeRingtone("nokia")).toBe("nokia");
    expect(normalizeRingtone("nokia_sms")).toBe("classic");
    expect(normalizeRingtone("radar")).toBe("classic");
    expect(normalizeRingtone(null)).toBe("classic");
  });

  it("finishes each tone before it repeats", () => {
    for (const id of RINGTONE_IDS) {
      expect(ringtoneLengthMs(id)).toBeLessThan(ringtoneLoopMs(id));
    }
  });
});
