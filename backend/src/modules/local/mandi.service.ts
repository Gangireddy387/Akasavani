import { env } from "../../config/env.js";
import { fetchJson, TtlCache } from "./ttlCache.js";

type MandiRow = {
  state?: string;
  district?: string;
  market?: string;
  commodity?: string;
  variety?: string;
  arrival_date?: string;
  min_price?: number | string;
  max_price?: number | string;
  modal_price?: number | string;
};

export type MandiPrice = {
  market: string;
  district: string;
  commodity: string;
  variety: string;
  minPrice: number;
  maxPrice: number;
  modalPrice: number;
  arrivalDate: string;
};

export type MandiResult = {
  scope: "district" | "state";
  records: MandiPrice[];
};

const cache = new TtlCache<MandiPrice[]>(env.mandi.cacheTtlSec * 1000, 500, 5 * 60 * 1000);

export const mandiConfigured = () => Boolean(env.mandi.apiKey);

/** Agmarknet dates come as DD/MM/YYYY. */
function isoDate(value = "") {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : value;
}

export function normalizeMandiRows(rows: MandiRow[]): MandiPrice[] {
  const seen = new Set<string>();
  const out: MandiPrice[] = [];
  for (const row of rows) {
    const modal = Number(row.modal_price);
    if (!row.commodity || !Number.isFinite(modal) || modal <= 0) continue;
    const price: MandiPrice = {
      market: String(row.market || "").replace(/\s+/g, " ").trim(),
      district: String(row.district || "").trim(),
      commodity: String(row.commodity).trim(),
      variety: String(row.variety || "").trim(),
      minPrice: Number(row.min_price) || modal,
      maxPrice: Number(row.max_price) || modal,
      modalPrice: modal,
      arrivalDate: isoDate(row.arrival_date),
    };
    const key = `${price.market}|${price.commodity}|${price.variety}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(price);
  }
  return out.sort(
    (a, b) => b.arrivalDate.localeCompare(a.arrivalDate) || a.commodity.localeCompare(b.commodity),
  );
}

async function fetchRows(filters: Record<string, string>) {
  const params = new URLSearchParams({
    "api-key": env.mandi.apiKey,
    format: "json",
    limit: "200",
  });
  for (const [field, value] of Object.entries(filters)) {
    if (value) params.set(`filters[${field}]`, value);
  }
  const url = `https://api.data.gov.in/resource/${env.mandi.resourceId}?${params}`;
  const data = await fetchJson<{ records?: MandiRow[] }>(url, 10_000);
  return normalizeMandiRows(data.records || []);
}

export async function localMandiPrices(district: string, state: string): Promise<MandiResult> {
  const d = district.trim();
  const s = state.trim();
  const inDistrict = await cache.get(`d|${s.toLowerCase()}|${d.toLowerCase()}`, () =>
    fetchRows({ "state.keyword": s, district: d }),
  );
  if (inDistrict.length || !s) return { scope: "district", records: inDistrict };
  const inState = await cache.get(`s|${s.toLowerCase()}`, () => fetchRows({ "state.keyword": s }));
  return { scope: "state", records: inState };
}
