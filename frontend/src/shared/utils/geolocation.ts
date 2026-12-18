export type LocalityParts = {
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

function pick(...vals: Array<string | undefined | null>) {
  for (const v of vals) {
    const s = String(v || "").trim();
    if (s) return s;
  }
  return "";
}

type NominatimAddress = Record<string, string | undefined>;

function localityFromAddress(a: NominatimAddress): LocalityParts {
  // India-oriented mapping from OSM / Nominatim fields
  const state = pick(a.state);

  const district = pick(
    a.state_district,
    a.county,
    a.city_district,
    a.district,
    a.region,
  );

  const mandal = pick(
    a.municipality,
    a.county && a.county !== district ? a.county : "",
    a.city,
    a.town,
    a.suburb,
    a.borough,
  );

  const village = pick(
    a.village,
    a.hamlet,
    a.neighbourhood,
    a.suburb,
    a.residential,
    a.locality,
    a.city_district,
  );

  // Avoid duplicating the same name across levels
  const cleanMandal = mandal && mandal !== district && mandal !== village ? mandal : mandal || "";
  const cleanVillage =
    village && village !== cleanMandal && village !== district ? village : village || "";

  return {
    state: state || "Andhra Pradesh",
    district: district || "",
    mandal: cleanMandal,
    village: cleanVillage,
  };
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
    const url =
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2` +
      `&lat=${lat}&lon=${lng}&zoom=16&addressdetails=1`;
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        "Accept-Language": "en",
      },
    });
    if (!res.ok) {
      return { label: coordsLabel(lat, lng), locality: empty };
    }
    const data = await res.json();
    const a = (data.address || {}) as NominatimAddress;
    const locality = localityFromAddress(a);
    const label =
      labelFromLocality(locality, "") ||
      String(data.display_name || "") ||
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
