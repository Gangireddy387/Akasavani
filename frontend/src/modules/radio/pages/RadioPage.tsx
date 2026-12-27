"use client";

import "@/styles/08-radio.css";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Pause, Play, RadioTower } from "lucide-react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { api } from "@/shared/services/api-client";
import type { Locale } from "@/shared/types/models";
import {
  Banner,
  EmptyState,
  PageHeader,
  Panel,
  SearchField,
  Skeleton,
} from "@/shared/components/ui";
import { IconRadio } from "@/shared/components/NavIcons";
import {
  gardenListenUrl,
  gardenOpenUrl,
  SOUTH_RADIO_CITIES,
  SOUTH_RADIO_PICKS,
  stationsByState,
  type RadioStation,
} from "../stations";

type SearchHit = {
  id: string;
  title: string;
  subtitle: string;
  type: string;
  url: string;
  country?: string;
};

type Playing = {
  id: string;
  title: string;
  subtitle: string;
  gardenPath: string;
  tone?: RadioStation["tone"];
};

function hitToPlaying(hit: SearchHit): Playing | null {
  if (hit.type !== "channel") return null;
  return {
    id: hit.id,
    title: hit.title,
    subtitle: hit.subtitle || hit.country || "",
    gardenPath: hit.url,
    tone: "teal",
  };
}

function stationToPlaying(station: RadioStation): Playing {
  return {
    id: station.id,
    title: station.title,
    subtitle: `${station.place} · ${station.language} · ${station.state}`,
    gardenPath: station.gardenPath,
    tone: station.tone,
  };
}

function WaveBars({ active }: { active?: boolean }) {
  return (
    <span className={`radio-wave ${active ? "is-on" : ""}`} aria-hidden>
      <span />
      <span />
      <span />
      <span />
      <span />
    </span>
  );
}

function StationCard({
  title,
  meta,
  tone = "teal",
  active,
  playing,
  onListen,
  gardenHref,
  locale,
}: {
  title: string;
  meta: string;
  tone?: RadioStation["tone"];
  active?: boolean;
  playing?: boolean;
  onListen: () => void;
  gardenHref: string;
  locale: Locale;
}) {
  return (
    <article className={`radio-station tone-${tone} ${active ? "is-live" : ""}`}>
      <div className="radio-station-art" aria-hidden>
        <span className="radio-station-orb" />
        <span className="radio-station-mark">
          <IconRadio size={28} />
        </span>
        <WaveBars active={active && playing} />
      </div>
      <div className="radio-station-body">
        <p className="radio-station-meta">{meta}</p>
        <h3 className="radio-station-title">{title}</h3>
        <div className="radio-station-actions">
          <button
            type="button"
            className={`radio-listen-btn ${active && playing ? "is-playing" : ""}`}
            onClick={onListen}
          >
            <span className="radio-listen-icon" aria-hidden>
              {active && playing ? (
                <Pause size={14} strokeWidth={2.4} fill="currentColor" />
              ) : (
                <Play size={14} strokeWidth={2.4} fill="currentColor" />
              )}
            </span>
            {active && playing ? t(locale, "radioPlaying") : t(locale, "radioListen")}
          </button>
          <a
            className="radio-garden-link"
            href={gardenHref}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t(locale, "radioGarden")}
          </a>
        </div>
      </div>
    </article>
  );
}

export default function RadioPage() {
  const { locale, token } = useAuth();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [stateFilter, setStateFilter] = useState<string>("All");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const channelHits = useMemo(
    () =>
      hits.filter(
        (h) =>
          h.type === "channel" &&
          !/Pakistan|United States|United Kingdom|Brazil|Qatar|UAE|United Arab|Vatican|Indonesia|Lebanon|Senegal|France|El Salvador/i.test(
            `${h.subtitle} ${h.country || ""}`
          )
      ),
    [hits]
  );

  const grouped = useMemo(() => stationsByState(SOUTH_RADIO_PICKS), []);

  const visibleGroups = useMemo(() => {
    if (stateFilter === "All") return grouped;
    return grouped.filter((g) => g.state === stateFilter);
  }, [grouped, stateFilter]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      setSearchError("");
      setSearching(false);
      return;
    }
    if (!token) {
      setHits([]);
      setSearchError(t(locale, "signInRadioSearch"));
      setSearching(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchError("");
      try {
        const data = await api.radioSearch(token, q);
        if (!cancelled) setHits(data.hits || []);
      } catch (err) {
        if (cancelled) return;
        setHits([]);
        setSearchError(err instanceof Error ? err.message : t(locale, "searchFailed"));
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, token, locale]);

  function startAudio(channelId: string) {
    const audio = audioRef.current;
    if (!audio) return;
    setLoadError("");
    setIsPlaying(false);
    audio.src = gardenListenUrl(channelId);
    audio.load();
    void audio
      .play()
      .then(() => {
        setIsPlaying(true);
        setLoadError("");
      })
      .catch((err: unknown) => {
        setIsPlaying(false);
        const name =
          err && typeof err === "object" && "name" in err ? String((err as { name: string }).name) : "";
        setLoadError(t(locale, name === "NotAllowedError" ? "autoplayBlocked" : "couldNotStartStream"));
      });
  }

  useEffect(() => {
    if (playing) return;
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }, [playing]);

  function playStation(next: Playing) {
    setPlaying(next);
    startAudio(next.id);
  }

  function togglePlay() {
    const audio = audioRef.current;
    if (!audio || !playing) return;
    if (audio.paused) {
      if (audio.error || audio.networkState === HTMLMediaElement.NETWORK_NO_SOURCE || !audio.src) {
        startAudio(playing.id);
        return;
      }
      void audio
        .play()
        .then(() => {
          setIsPlaying(true);
          setLoadError("");
        })
        .catch((err: unknown) => {
          const name =
            err && typeof err === "object" && "name" in err ? String((err as { name: string }).name) : "";
          setLoadError(t(locale, name === "NotAllowedError" ? "autoplayBlocked" : "couldNotStartStream"));
        });
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }

  function stopPlay() {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    setIsPlaying(false);
    setPlaying(null);
    setLoadError("");
  }

  return (
    <div className={`radio-page${playing ? " is-playing" : ""}`}>
      <PageHeader
        title={t(locale, "radio")}
        subtitle={t(locale, "radioSubtitle")}
        actions={
          <a
            className="btn btn-secondary"
            href="https://radio.garden/"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t(locale, "radioOpenGarden")}
          </a>
        }
      />

      <Banner
        tone="info"
        size="sm"
        title={t(locale, "radioPoweredBy")}
      />

      <Panel className="radio-search-panel">
        <SearchField
          value={query}
          onChange={setQuery}
          onSearch={() => setQuery((q) => q.trim())}
          placeholder={t(locale, "radioSearchHint")}
          aria-label={t(locale, "search")}
        />
        <div className="radio-city-row" role="list" aria-label={t(locale, "indianCities")}>
          {SOUTH_RADIO_CITIES.map((city) => (
            <button
              key={city.label}
              type="button"
              className={`radio-city-chip ${query === city.query ? "is-on" : ""}`}
              aria-pressed={query === city.query}
              onClick={() => setQuery(city.query)}
            >
              {city.label}
            </button>
          ))}
        </div>
      </Panel>

      {searchError && (
        <Banner tone="danger" size="sm" title={searchError} />
      )}

      {query.trim().length >= 2 && (
        <section aria-label={t(locale, "searchResults")}>
          <div className="radio-section-head">
            <h2 className="radio-section-title">{t(locale, "search")}</h2>
            <p className="radio-section-count">
              {searching ? "…" : `${channelHits.length} ${t(locale, "stationsCount")}`}
            </p>
          </div>
          {searching ? (
            <div className="radio-grid mt-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-36 rounded-[1.25rem]" />
              ))}
            </div>
          ) : channelHits.length === 0 ? (
            <EmptyState
              icon={RadioTower}
              className="mt-2"
              title={t(locale, "noStationsFound")}
              description={t(locale, "radioSearchEmpty")}
            />
          ) : (
            <div className="radio-grid mt-2">
              {channelHits.map((hit) => {
                const active = playing?.id === hit.id;
                return (
                  <StationCard
                    key={`${hit.id}-${hit.url}`}
                    title={hit.title}
                    meta={hit.subtitle || t(locale, "liveRadio")}
                    tone="teal"
                    active={active}
                    playing={isPlaying}
                    onListen={() => {
                      const next = hitToPlaying(hit);
                      if (next) playStation(next);
                    }}
                    gardenHref={gardenOpenUrl(hit.url)}
                    locale={locale}
                  />
                );
              })}
            </div>
          )}
        </section>
      )}

      <section aria-label={t(locale, "featuredStations")}>
        <div className="radio-section-head">
          <div>
            <h2 className="radio-section-title">{t(locale, "radioPicks")}</h2>
            <p className="radio-section-sub">
              Search any Indian city. Featured picks start with South India stations.
            </p>
          </div>
          <p className="radio-section-count">{SOUTH_RADIO_PICKS.length} {t(locale, "stationsCount")}</p>
        </div>

        <div className="radio-state-row" role="tablist" aria-label={t(locale, "featuredStates")}>
          <button
            type="button"
            role="tab"
            aria-selected={stateFilter === "All"}
            className={`radio-state-chip ${stateFilter === "All" ? "is-on" : ""}`}
            onClick={() => setStateFilter("All")}
          >
            {t(locale, "allFeatured")}
          </button>
          {grouped.map((g) => (
            <button
              key={g.state}
              type="button"
              role="tab"
              aria-selected={stateFilter === g.state}
              className={`radio-state-chip ${stateFilter === g.state ? "is-on" : ""}`}
              onClick={() => setStateFilter(g.state)}
            >
              {g.state}
              <em>{g.stations.length}</em>
            </button>
          ))}
        </div>

        {visibleGroups.map((group) => (
          <div key={group.state} className="radio-state-block">
            <h3 className="radio-state-heading">
              <span>{group.state}</span>
              <em>{group.stations.length}</em>
            </h3>
            <div className="radio-grid">
              {group.stations.map((station) => {
                const active = playing?.id === station.id;
                return (
                  <StationCard
                    key={station.id}
                    title={station.title}
                    meta={`${station.place} · ${station.language}`}
                    tone={station.tone}
                    active={active}
                    playing={isPlaying}
                    onListen={() => playStation(stationToPlaying(station))}
                    gardenHref={gardenOpenUrl(station.gardenPath)}
                    locale={locale}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </section>

      <audio
        ref={audioRef}
        preload="none"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onError={() => {
          setIsPlaying(false);
          setLoadError(t(locale, "streamUnavailable"));
        }}
      />

      {mounted &&
        playing &&
        createPortal(
          <div className="radio-now-dock" role="presentation">
            <div
              className={`radio-now tone-${playing.tone || "teal"}${isPlaying ? " is-live" : ""}`}
              role="region"
              aria-label={t(locale, "radioNowPlaying")}
            >
              <div className="radio-now-main">
                <div className="radio-now-art" aria-hidden>
                  <IconRadio size={22} />
                  <WaveBars active={isPlaying} />
                </div>
                <div className="radio-now-copy">
                  <p className="radio-now-label">
                    <span className="radio-now-live-dot" aria-hidden />
                    {isPlaying ? t(locale, "liveNow") : t(locale, "radioNowPlaying")}
                  </p>
                  <strong className="radio-now-title">{playing.title}</strong>
                  <p className="radio-now-sub">{playing.subtitle}</p>
                </div>
                <div className="radio-now-actions">
                  <button
                    type="button"
                    className="radio-now-play"
                    onClick={togglePlay}
                    aria-label={isPlaying ? t(locale, "pause") : t(locale, "play")}
                  >
                    {isPlaying ? (
                      <Pause size={18} strokeWidth={2.4} fill="currentColor" aria-hidden />
                    ) : (
                      <Play size={18} strokeWidth={2.4} fill="currentColor" aria-hidden />
                    )}
                  </button>
                  <button
                    type="button"
                    className="radio-now-stop"
                    onClick={stopPlay}
                    aria-label={t(locale, "radioStop")}
                  >
                    {t(locale, "radioStop")}
                  </button>
                  <a
                    className="radio-now-open"
                    href={gardenOpenUrl(playing.gardenPath)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t(locale, "open")}
                  </a>
                </div>
              </div>
              {loadError && <p className="radio-now-error">{loadError}</p>}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
