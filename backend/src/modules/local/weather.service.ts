import { env } from "../../config/env.js";
import { fetchJson, TtlCache } from "./ttlCache.js";

type GeoResult = {
  name: string;
  latitude: number;
  longitude: number;
  admin1?: string;
  admin2?: string;
  feature_code?: string;
};

export type GeoPlace = { name: string; state: string; lat: number; lon: number };

export type LocalWeather = {
  place: GeoPlace;
  current: {
    tempC: number;
    feelsLikeC: number;
    humidity: number;
    windKmh: number;
    precipitationMm: number;
    code: number;
    time: string;
  };
  daily: { date: string; code: number; maxC: number; minC: number; rainChance: number | null }[];
};

type ForecastResponse = {
  current: {
    time: string;
    temperature_2m: number;
    relative_humidity_2m: number;
    apparent_temperature: number;
    precipitation: number;
    weather_code: number;
    wind_speed_10m: number;
  };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max?: (number | null)[];
  };
};

const norm = (value: string) => value.trim().toLowerCase();
const letters = (value: string) => norm(value).replace(/district/g, "").replace(/[^\p{L}]/gu, "");
const geoCache = new TtlCache<GeoPlace | null>(7 * 24 * 60 * 60 * 1000, 2000);
const weatherCache = new TtlCache<LocalWeather>(env.weatherCacheTtlSec * 1000);

const GENERIC_WORDS = new Set([
  "district", "urban", "rural", "suburban", "north", "south", "east", "west", "central",
  "city", "mandal", "tehsil", "taluk", "taluka", "block", "the",
]);
const MAX_LOOKUPS = 6;

/**
 * Names to try with the geocoder, best first. Many Indian district names
 * ("Medchal-Malkajgiri", "Bengaluru Urban") are not in its gazetteer, so fall back
 * to the reader's village and mandal, then to the pieces of the district name.
 */
export function geoNameCandidates(district: string, hints: string[] = []): string[] {
  const clean = (s: string) =>
    s.replace(/\b(mandal|tehsil|taluka?|district|block)\b/gi, " ").replace(/\s+/g, " ").trim();
  const parts = district
    .split(/[-–/,&]|\band\b/i)
    .map(clean)
    .filter(Boolean);
  const words = parts
    .flatMap((p) => p.split(" "))
    .filter((w) => w.length >= 4 && !GENERIC_WORDS.has(w.toLowerCase()));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of [district.trim(), ...hints.map(clean), ...parts, ...words]) {
    const key = norm(name);
    if (key.length < 3 || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out.slice(0, MAX_LOOKUPS);
}

/** In-state results first, then the requested district, then populated places. */
export function pickGeoResult(
  results: GeoResult[],
  state: string,
  opts: { district?: string; strictState?: boolean } = {},
): GeoResult | null {
  if (!results.length) return null;
  const wanted = norm(state);
  const inState = wanted ? results.filter((r) => norm(r.admin1 || "") === wanted) : results;
  if (opts.strictState && wanted && !inState.length) return null;
  const pool = inState.length ? inState : results;
  const districtKey = opts.district ? letters(opts.district) : "";
  const inDistrict = districtKey
    ? pool.filter((r) => r.admin2 && letters(r.admin2) === districtKey)
    : [];
  const best = inDistrict.length ? inDistrict : pool;
  return best.find((r) => /^(PPL|ADM)/.test(r.feature_code || "")) || best[0];
}

async function geocodeName(
  name: string,
  state: string,
  district: string,
  strictState: boolean,
): Promise<GeoPlace | null> {
  const key = `${norm(name)}|${norm(state)}|${norm(district)}|${strictState ? 1 : 0}`;
  return geoCache.get(key, async () => {
    const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
    url.search = new URLSearchParams({
      name,
      count: "10",
      countryCode: "IN",
      language: "en",
      format: "json",
    }).toString();
    const data = await fetchJson<{ results?: GeoResult[] }>(url.toString());
    const hit = pickGeoResult(data.results || [], state, { district, strictState });
    if (!hit) return null;
    return { name: hit.name, state: hit.admin1 || state, lat: hit.latitude, lon: hit.longitude };
  });
}

export async function geocodeDistrict(
  district: string,
  state: string,
  hints: string[] = [],
): Promise<GeoPlace | null> {
  const candidates = geoNameCandidates(district, hints);
  for (const [i, name] of candidates.entries()) {
    const place = await geocodeName(name, state, district, i > 0);
    if (place) return place;
  }
  return null;
}

export async function localWeather(
  district: string,
  state: string,
  hints: string[] = [],
): Promise<LocalWeather | null> {
  const place = await geocodeDistrict(district, state, hints);
  if (!place) return null;
  const key = `${place.lat.toFixed(2)},${place.lon.toFixed(2)}`;
  return weatherCache.get(key, async () => {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.search = new URLSearchParams({
      latitude: String(place.lat),
      longitude: String(place.lon),
      current:
        "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
      timezone: "Asia/Kolkata",
      forecast_days: "3",
    }).toString();
    const data = await fetchJson<ForecastResponse>(url.toString());
    const c = data.current;
    return {
      place,
      current: {
        tempC: c.temperature_2m,
        feelsLikeC: c.apparent_temperature,
        humidity: c.relative_humidity_2m,
        windKmh: c.wind_speed_10m,
        precipitationMm: c.precipitation,
        code: c.weather_code,
        time: c.time,
      },
      daily: data.daily.time.map((date, i) => ({
        date,
        code: data.daily.weather_code[i],
        maxC: data.daily.temperature_2m_max[i],
        minC: data.daily.temperature_2m_min[i],
        rainChance: data.daily.precipitation_probability_max?.[i] ?? null,
      })),
    };
  });
}
