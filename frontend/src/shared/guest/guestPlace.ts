import type { Location } from "@/shared/types/models";

const GUEST_PLACE_KEY = "akasavani_guest_place";

export function readGuestPlace(): Location | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = JSON.parse(localStorage.getItem(GUEST_PLACE_KEY) || "null") as Partial<Location> | null;
    const district = String(raw?.district || "").trim();
    if (!district) return null;
    return {
      state: String(raw?.state || "").trim(),
      district,
      mandal: String(raw?.mandal || "").trim(),
      village: String(raw?.village || "").trim(),
    };
  } catch {
    return null;
  }
}

export function writeGuestPlace(place: Location | null) {
  if (typeof window === "undefined") return;
  if (place?.district) localStorage.setItem(GUEST_PLACE_KEY, JSON.stringify(place));
  else localStorage.removeItem(GUEST_PLACE_KEY);
}
