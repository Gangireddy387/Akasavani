"use client";

import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Sun,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api, type LocalWeather, type MandiPrice } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t, tf } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { SearchField, Skeleton } from "@/shared/components/ui";
import { ReadAloudButton } from "@/shared/voice/ReadAloudButton";
import { WEATHER_LABEL_KEYS, weatherKind, type WeatherKind } from "../utils/weatherCodes";

const WEATHER_ICONS: Record<WeatherKind, LucideIcon> = {
  clear: Sun,
  partlyCloudy: CloudSun,
  cloudy: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  snow: CloudSnow,
  thunder: CloudLightning,
};

const MANDI_PREVIEW = 6;

type Load<T> = { status: "loading" } | { status: "error" } | { status: "ready"; data: T };

type MandiData = { configured: boolean; scope: "district" | "state"; records: MandiPrice[] };

const rupees = (value: number) => `₹${Math.round(value).toLocaleString("en-IN")}`;

function dayLabel(locale: Locale, date: string, index: number) {
  if (index === 0) return t(locale, "todayLabel");
  if (index === 1) return t(locale, "tomorrowLabel");
  return new Date(`${date}T00:00:00`).toLocaleDateString(`${locale}-IN`, { weekday: "short" });
}

function WeatherCard({ locale, weather }: { locale: Locale; weather: LocalWeather }) {
  const kind = weatherKind(weather.current.code);
  const Icon = WEATHER_ICONS[kind];
  const condition = t(locale, WEATHER_LABEL_KEYS[kind]);
  const temp = Math.round(weather.current.tempC);
  const tomorrow = weather.daily[1];
  const spoken = [
    `${t(locale, "weatherTitle")}: ${temp}°, ${condition}.`,
    tomorrow?.rainChance != null
      ? `${t(locale, "tomorrowLabel")}: ${tf(locale, "rainChanceValue", { value: tomorrow.rainChance })}.`
      : "",
  ].join(" ");

  return (
    <section className="local-card local-weather" aria-label={t(locale, "weatherTitle")}>
      <header className="local-card-head">
        <h3>{t(locale, "weatherTitle")}</h3>
        <ReadAloudButton text={spoken} locale={locale} languageHint={locale} />
      </header>
      <div className="local-weather-now">
        <Icon size={40} aria-hidden className={`local-wx-icon is-${kind}`} />
        <strong className="local-weather-temp">{temp}°</strong>
        <div className="local-weather-meta">
          <span className="local-weather-cond">{condition}</span>
          <span>{tf(locale, "feelsLike", { temp: Math.round(weather.current.feelsLikeC) })}</span>
          <span>
            {tf(locale, "humidityValue", { value: weather.current.humidity })} ·{" "}
            {tf(locale, "windValue", { value: Math.round(weather.current.windKmh) })}
          </span>
        </div>
      </div>
      <ol className="local-weather-days">
        {weather.daily.map((day, index) => {
          const dayKind = weatherKind(day.code);
          const DayIcon = WEATHER_ICONS[dayKind];
          return (
            <li key={day.date}>
              <span className="local-day-name">{dayLabel(locale, day.date, index)}</span>
              <DayIcon size={20} aria-label={t(locale, WEATHER_LABEL_KEYS[dayKind])} />
              <span className="local-day-temp">
                {Math.round(day.maxC)}° / {Math.round(day.minC)}°
              </span>
              {day.rainChance != null && day.rainChance >= 20 ? (
                <span className="local-day-rain">
                  {tf(locale, "rainChanceValue", { value: day.rainChance })}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function MandiCard({
  locale,
  data,
  district,
  state,
}: {
  locale: Locale;
  data: MandiData;
  district: string;
  state: string;
}) {
  const [filter, setFilter] = useState("");
  const [expanded, setExpanded] = useState(false);
  const matches = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return data.records;
    return data.records.filter(
      (r) => r.commodity.toLowerCase().includes(q) || r.market.toLowerCase().includes(q),
    );
  }, [data.records, filter]);
  const shown = expanded || filter ? matches : matches.slice(0, MANDI_PREVIEW);
  const latest = data.records[0]?.arrivalDate;

  return (
    <section className="local-card local-mandi" aria-label={t(locale, "mandiTitle")}>
      <header className="local-card-head">
        <h3>{t(locale, "mandiTitle")}</h3>
        {latest ? (
          <span className="meta">
            {tf(locale, "mandiAsOf", {
              date: new Date(`${latest}T00:00:00`).toLocaleDateString(`${locale}-IN`, {
                day: "numeric",
                month: "short",
              }),
            })}
          </span>
        ) : null}
      </header>
      <p className="meta local-mandi-unit">{t(locale, "mandiUnit")}</p>
      {data.scope === "state" && data.records.length > 0 ? (
        <p className="meta local-mandi-note">{tf(locale, "mandiStateFallback", { district, state })}</p>
      ) : null}
      {data.records.length === 0 ? (
        <p className="meta">{t(locale, "mandiEmpty")}</p>
      ) : (
        <>
          {data.records.length > MANDI_PREVIEW ? (
            <SearchField
              className="local-mandi-search"
              value={filter}
              onChange={setFilter}
              onSearch={() => undefined}
              placeholder={t(locale, "mandiSearch")}
            />
          ) : null}
          <ul className="local-mandi-list">
            {shown.map((row) => (
              <li key={`${row.market}|${row.commodity}|${row.variety}`}>
                <div className="local-mandi-crop">
                  <strong>{row.commodity}</strong>
                  <span>
                    {row.variety && row.variety !== row.commodity ? `${row.variety} · ` : ""}
                    {row.market}
                    {data.scope === "state" && row.district ? `, ${row.district}` : ""}
                  </span>
                </div>
                <div className="local-mandi-price">
                  <strong>{rupees(row.modalPrice)}</strong>
                  {row.minPrice !== row.maxPrice ? (
                    <span>
                      {rupees(row.minPrice)}–{rupees(row.maxPrice)}
                    </span>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          {!filter && matches.length > MANDI_PREVIEW ? (
            <button type="button" className="local-more-btn" onClick={() => setExpanded((v) => !v)}>
              {expanded
                ? t(locale, "mandiShowLess")
                : tf(locale, "mandiShowAll", { count: matches.length })}
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}

/** Weather and mandi prices for the reader's district; `only` shows a single card on its own page. */
export function LocalTodayCards({ only }: { only?: "weather" | "mandi" } = {}) {
  const { locale, place } = useAuth();
  const district = place?.district?.trim() || "";
  const state = place?.state?.trim() || "";
  const village = place?.village?.trim() || "";
  const mandal = place?.mandal?.trim() || "";
  const showWeather = only !== "mandi";
  const showMandi = only !== "weather";
  const [weather, setWeather] = useState<Load<LocalWeather>>({ status: "loading" });
  const [mandi, setMandi] = useState<Load<MandiData>>({ status: "loading" });

  useEffect(() => {
    if (!district) return;
    let cancelled = false;
    if (showWeather) {
      setWeather({ status: "loading" });
      api
        .localWeather(district, state, { village, mandal })
        .then((res) => !cancelled && setWeather({ status: "ready", data: res.weather }))
        .catch(() => !cancelled && setWeather({ status: "error" }));
    }
    if (showMandi) {
      setMandi({ status: "loading" });
      api
        .localMandi(district, state)
        .then((res) => !cancelled && setMandi({ status: "ready", data: res }))
        .catch(() => !cancelled && setMandi({ status: "error" }));
    }
    return () => {
      cancelled = true;
    };
  }, [district, state, village, mandal, showWeather, showMandi]);

  if (!district) {
    return <p className="meta local-today-empty">{t(locale, "chooseAreaForLocal")}</p>;
  }

  const mandiOff = mandi.status === "ready" && !mandi.data.configured;
  const mandiHidden = !showMandi || (mandiOff && !only);

  return (
    <div className="local-today">
      {only ? null : (
        <h2 className="local-today-title">{tf(locale, "todayInPlace", { place: district })}</h2>
      )}
      <div className={`local-today-grid ${only ? "is-single" : ""}`}>
        {!showWeather ? null : weather.status === "loading" ? (
          <section className="local-card">
            <Skeleton lines={4} />
          </section>
        ) : weather.status === "error" ? (
          <section className="local-card">
            <p className="meta">{t(locale, "weatherUnavailable")}</p>
          </section>
        ) : (
          <WeatherCard locale={locale} weather={weather.data} />
        )}
        {mandiHidden ? null : mandi.status === "loading" ? (
          <section className="local-card">
            <Skeleton lines={5} />
          </section>
        ) : mandi.status === "error" || mandiOff ? (
          <section className="local-card">
            <p className="meta">{t(locale, "mandiUnavailable")}</p>
          </section>
        ) : (
          <MandiCard locale={locale} data={mandi.data} district={district} state={state} />
        )}
      </div>
      <p className="meta local-today-source">{t(locale, "localDataSource")}</p>
    </div>
  );
}
