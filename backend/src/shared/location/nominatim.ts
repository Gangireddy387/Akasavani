type NominatimAddress = Record<string, string | undefined>;

export type PlaceHit = {
  label: string;
  lat: number;
  lng: number;
  state: string;
  district: string;
  mandal: string;
  village: string;
};

const UA = "Akasavani/1.0 (hyperlocal; https://akasavani.local)";

function pick(...vals: Array<string | undefined | null>) {
  for (const v of vals) {
    const s = String(v || "").trim();
    if (s) return s;
  }
  return "";
}

function localityFromAddress(a: NominatimAddress) {
  const state = pick(a.state);
  const district = pick(a.state_district, a.county, a.city_district, a.district, a.region);
  let mandal = pick(a.county, a.municipality, a.city_district, a.suburb);
  if (mandal && district && mandal.toLowerCase() === district.toLowerCase()) {
    mandal = pick(a.municipality, a.city_district, a.suburb, a.town);
  }
  const village = pick(a.village, a.hamlet, a.town, a.city, a.suburb, a.neighbourhood);
  return { state, district, mandal, village };
}

async function nominatim(path: string) {
  const res = await fetch(`https://nominatim.openstreetmap.org/${path}`, {
    headers: {
      Accept: "application/json",
      "Accept-Language": "en",
      "User-Agent": UA,
    },
  });
  if (!res.ok) {
    throw new Error(`Nominatim ${res.status}`);
  }
  return res.json();
}

export async function searchPlaces(q: string): Promise<PlaceHit[]> {
  const query = q.trim();
  if (query.length < 2) return [];
  const data = (await nominatim(
    `search?format=jsonv2&addressdetails=1&countrycodes=in&limit=8&q=${encodeURIComponent(query)}`,
  )) as Array<{
    display_name?: string;
    lat?: string;
    lon?: string;
    address?: NominatimAddress;
  }>;
  return (Array.isArray(data) ? data : []).map((row) => {
    const locality = localityFromAddress(row.address || {});
    return {
      label: String(row.display_name || query),
      lat: Number(row.lat),
      lng: Number(row.lon),
      ...locality,
    };
  });
}

export async function reversePlace(lat: number, lng: number): Promise<PlaceHit> {
  const data = (await nominatim(
    `reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=16&addressdetails=1`,
  )) as { display_name?: string; address?: NominatimAddress };
  const locality = localityFromAddress(data.address || {});
  return {
    label: String(data.display_name || `${lat.toFixed(4)}, ${lng.toFixed(4)}`),
    lat,
    lng,
    ...locality,
  };
}
