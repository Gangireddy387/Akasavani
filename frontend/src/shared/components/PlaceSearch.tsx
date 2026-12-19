"use client";

import { useState } from "react";
import { Button, TextField } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";

export type PlaceHit = {
  label: string;
  lat: number;
  lng: number;
  state: string;
  district: string;
  mandal: string;
  village: string;
};

export function PlaceSearch({
  locale,
  onPick,
}: {
  locale: Locale;
  onPick: (place: PlaceHit) => void;
}) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [places, setPlaces] = useState<PlaceHit[]>([]);

  async function search() {
    const query = q.trim();
    if (query.length < 2) {
      setError(t(locale, "searchPlaceHint"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`${API_URL}/location/search?q=${encodeURIComponent(query)}`);
      const data = (await res.json()) as { places?: PlaceHit[]; error?: string };
      if (!res.ok) throw new Error(data.error || t(locale, "noPlacesFound"));
      setPlaces(data.places || []);
      if (!data.places?.length) setError(t(locale, "noPlacesFound"));
    } catch (err) {
      setPlaces([]);
      setError(err instanceof Error ? err.message : t(locale, "noPlacesFound"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="place-search mt-3">
      <div className="action-row">
        <TextField
          size="sm"
          label={t(locale, "searchPlace")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t(locale, "searchPlaceHint")}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void search();
            }
          }}
        />
        <Button type="button" size="sm" variant="tonal" disabled={busy} onClick={() => void search()}>
          {busy ? t(locale, "working") : t(locale, "search")}
        </Button>
      </div>
      {error ? <p className="meta !mt-1">{error}</p> : null}
      {places.length > 0 && (
        <ul className="place-search-results mt-2">
          {places.map((place) => (
            <li key={`${place.lat},${place.lng},${place.label}`}>
              <button
                type="button"
                className="place-search-hit"
                onClick={() => {
                  onPick(place);
                  setPlaces([]);
                }}
              >
                {place.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
