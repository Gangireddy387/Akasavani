import { apiBaseUrl } from "@/shared/utils/apiBase";

type LocalityParts = {
  state: string;
  district: string;
  mandal: string;
  village: string;
};

export type DeviceLocation = {
  lat: number;
  lng: number;
  label: string;
  accuracy?: number;
  locality: LocalityParts;
};

function coordsLabel(lat: number, lng: number) {
  return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}

function labelFromLocality(parts: LocalityParts, fallback: string) {
  const line = [parts.village, parts.mandal, parts.district, parts.state]
    .filter(Boolean)
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .join(", ");
  return line || fallback;
}

async function reverseGeocode(lat: number, lng: number): Promise<{
  label: string;
  locality: LocalityParts;
}> {
  const empty: LocalityParts = {
    state: "",
    district: "",
    mandal: "",
    village: "",
  };
  try {
    const api = apiBaseUrl();
    const res = await fetch(`${api}/location/reverse?lat=${lat}&lng=${lng}`);
    if (!res.ok) {
      return { label: coordsLabel(lat, lng), locality: empty };
    }
    const data = (await res.json()) as {
      place?: {
        label?: string;
        state?: string;
        district?: string;
        mandal?: string;
        village?: string;
      };
    };
    const place = data.place;
    const locality: LocalityParts = {
      state: place?.state || "",
      district: place?.district || "",
      mandal: place?.mandal || "",
      village: place?.village || "",
    };
    const label =
      labelFromLocality(locality, "") ||
      String(place?.label || "") ||
      coordsLabel(lat, lng);
    return { label, locality };
  } catch {
    return { label: coordsLabel(lat, lng), locality: empty };
  }
}

/** Ask browser for GPS and reverse-geocode into locality fields. */
export function getDeviceLocation(timeoutMs = 12000): Promise<DeviceLocation | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const { label, locality } = await reverseGeocode(lat, lng);
        resolve({
          lat,
          lng,
          label,
          accuracy: pos.coords.accuracy,
          locality,
        });
      },
      () => resolve(null),
      {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 30_000,
      },
    );
  });
}

/** Detect locality for signup forms (GPS → state / district / mandal / village). */
export async function detectLocality(timeoutMs = 12000): Promise<{
  location: DeviceLocation;
} | null> {
  const location = await getDeviceLocation(timeoutMs);
  if (!location) return null;
  return { location };
}
