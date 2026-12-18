"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { api, type EventItem } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import {
  Banner,
  Button,
  Card,
  DateField,
  ImageUploadField,
  MediaGallery,
  PageHeader,
  SearchField,
  ServiceBoardBody,
  TextArea,
  TextField,
  Toast,
} from "@/shared/components/ui";

function eventMedia(event: { mediaUrls?: string[]; mediaUrl?: string }) {
  return event.mediaUrls?.length
    ? event.mediaUrls
    : event.mediaUrl
      ? [event.mediaUrl]
      : [];
}

async function shareListing(event: {
  id: string;
  title: string;
  description: string;
  venue?: string;
  location: { district: string; village?: string; mandal?: string };
}) {
  const { shareAkasavaniItem } = await import("@/shared/utils/whatsappShare");
  const result = await shareAkasavaniItem({
    module: "event",
    id: event.id,
    title: event.title,
    detail: [event.venue, event.description].filter(Boolean).join(" · "),
    district: event.location.district,
    mandal: event.location.mandal,
    place: event.location.village || event.location.district,
  });
  if (result === "shared" || result === "whatsapp") return "Shared on WhatsApp";
  if (result === "copied") return "Copied district link";
  return "";
}

function EventCardBody({
  title,
  description,
  venue,
  startsAt,
  place,
  mediaUrls,
  expanded,
}: {
  title: string;
  description: string;
  venue: string;
  startsAt: string;
  place?: string;
  mediaUrls?: string[];
  expanded?: boolean;
}) {
  return (
    <>
      <MediaGallery urls={mediaUrls} className="story-media-bleed" />
      <div className="story-body">
        {startsAt && (
          <p className="text-sm font-bold text-[var(--amber)]">
            {Number.isNaN(+new Date(startsAt))
              ? startsAt
              : new Date(startsAt).toLocaleString()}
          </p>
        )}
        <h2 className="card-title mt-1.5">{title || "Untitled event"}</h2>
        {(venue || place) && (
          <p className="meta">{[venue, place].filter(Boolean).join(" · ")}</p>
        )}
        {description && (
          <p className={`body-text ${expanded ? "" : "line-clamp-3"}`}>{description}</p>
        )}
      </div>
    </>
  );
}

export default function EventsPage() {
  const { token, user, locale } = useAuth();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [q, setQ] = useState("");
  const [composeOpen, setComposeOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [venue, setVenue] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [framedUrls, setFramedUrls] = useState<string[]>([]);
  const [uploadReset, setUploadReset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  async function load() {
    const district = user?.location.district;
    if (!district) {
      setEvents([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const query = `?district=${encodeURIComponent(district)}`;
      const data = await api.events(token, query);
      setEvents(data.events);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load events");
    } finally {
      setLoading(false);
    }
  }

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return events;
    return events.filter((e) =>
      [e.title, e.venue, e.description, e.location.district, e.location.village]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [events, q]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.location.district]);

  useEffect(() => {
    if (loading || !events.length) return;
    const id = new URLSearchParams(window.location.search).get("id");
    if (!id) return;
    if (events.some((e) => e.id === id)) {
      setExpandedId(id);
      setStatus("Opened shared event");
    }
    const params = new URLSearchParams(window.location.search);
    params.delete("id");
    params.delete("d");
    const next = params.toString();
    window.history.replaceState(
      null,
      "",
      next ? `${window.location.pathname}?${next}` : window.location.pathname,
    );
  }, [loading, events]);

  function closeCompose() {
    setComposeOpen(false);
    setError("");
  }

  async function createEvent(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setError("");
    setBusy(true);
    try {
      const mediaUrls: string[] = [];
      for (let i = 0; i < framedUrls.length; i++) {
        const uploaded = await api.uploadImage(
          token,
          framedUrls[i],
          `event-${Date.now()}-${i}`,
        );
        mediaUrls.push(uploaded.url);
      }
      const { event } = await api.createEvent(token, {
        title,
        description,
        venue,
        startsAt: new Date(startsAt).toISOString(),
        ...(mediaUrls.length ? { mediaUrls, mediaUrl: mediaUrls[0] } : {}),
      });
      setEvents((prev) =>
        [...prev, event].sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt)),
      );
      setTitle("");
      setDescription("");
      setVenue("");
      setStartsAt("");
      setFramedUrls([]);
      setUploadReset((n) => n + 1);
      setComposeOpen(false);
      setStatus("Event published — it also appears in the local feed");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create event");
    } finally {
      setBusy(false);
    }
  }

  const placeLabel = user?.location.village || user?.location.district || "";

  return (
    <div className="page-stack service-board">
      <PageHeader
        title={t(locale, "events")}
        subtitle="Gram sabhas, skill melas, and neighbourhood gatherings in one place."
        actions={
          token ? (
            <Button
              type="button"
              size="sm"
              onClick={() => setComposeOpen(true)}
            >
              + Create event
            </Button>
          ) : undefined
        }
        toolbar={
          <div className="service-board-toolbar">
            <div className="service-board-toolbar-main">
              <SearchField
                className="service-board-search"
                value={q}
                onChange={setQ}
                onSearch={() => undefined}
                placeholder="Search events or venues"
              />
            </div>
            <p className="meta service-board-count">
              {loading ? "Loading…" : `${visible.length} upcoming`}
              {placeLabel ? ` · ${placeLabel}` : ""}
            </p>
          </div>
        }
      />

      {error && (
        <Banner tone="danger" size="sm" title="Events">
          <div className="flex flex-wrap items-center gap-2">
            <span>{error}</span>
            <Button type="button" size="sm" variant="ghost" onClick={() => void load()}>
              Retry
            </Button>
          </div>
        </Banner>
      )}
      {status && <Toast tone="success">{status}</Toast>}

      <ServiceBoardBody
        loading={loading}
        isEmpty={!visible.length && !composeOpen}
        emptyTitle={events.length ? "No events match your search" : "No upcoming events yet"}
        emptyDescription={
          events.length
            ? "Try another keyword or clear the search."
            : "Create one to get started — it will also appear in the local feed."
        }
        emptyAction={
          events.length ? (
            <Button type="button" size="sm" variant="ghost" onClick={() => setQ("")}>
              Clear search
            </Button>
          ) : token ? (
            <Button type="button" size="sm" onClick={() => setComposeOpen(true)}>
              + Create event
            </Button>
          ) : undefined
        }
      >
        <div className="card-grid cols-3 service-board-grid">
          {visible.map((event) => {
            const open = expandedId === event.id;
            return (
              <Card key={event.id} className="service-board-card">
                <span className="service-board-chip service-board-chip--event">Event</span>
                <EventCardBody
                  title={event.title}
                  description={event.description}
                  venue={event.venue}
                  startsAt={event.startsAt}
                  place={event.location.village || event.location.district}
                  mediaUrls={eventMedia(event)}
                  expanded={open}
                />
                <div className="service-board-actions">
                  {event.description.length > 120 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setExpandedId(open ? null : event.id)}
                    >
                      {open ? "Show less" : "Read more"}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="tonal"
                    onClick={() =>
                      void shareListing(event).then((msg) => msg && setStatus(msg))
                    }
                  >
                    Share
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      </ServiceBoardBody>

      {composeOpen && (
        <div className="compose-sheet" role="dialog" aria-modal="true">
          <button
            type="button"
            className="compose-backdrop"
            aria-label="Close"
            onClick={closeCompose}
          />
          <form className="compose-panel glass" onSubmit={createEvent}>
            <div className="panel-head">
              <h2 className="section-label">Create local event</h2>
              <button type="button" className="nav-back" aria-label="Close" onClick={closeCompose}>
                ✕
              </button>
            </div>
            <p className="compose-lead meta">Also appears on the local feed when published.</p>
            <div className="compose-body">
              {error && composeOpen && (
                <Banner tone="danger" size="sm" title="Could not create">
                  {error}
                </Banner>
              )}
              <div className="form-section">
                <p className="form-section-title">Event details</p>
                <div className="field-grid cols-2">
                  <TextField
                    size="sm"
                    label="Title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                  <TextField
                    size="sm"
                    label="Venue"
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                    required
                  />
                  <DateField
                    className="span-2"
                    label="Starts at"
                    value={startsAt}
                    onChange={(e) => setStartsAt(e.target.value)}
                    required
                  />
                  <TextArea
                    className="span-2"
                    size="sm"
                    label="Description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    minLength={5}
                    required
                    rows={3}
                  />
                </div>
              </div>
              <div className="form-section">
                <p className="form-section-title">Photos (optional)</p>
                <ImageUploadField
                  label="Event photos"
                  maxImages={4}
                  resetKey={uploadReset}
                  onFramedUrlsChange={setFramedUrls}
                />
              </div>
            </div>
            <div className="compose-actions">
              <Button type="button" size="sm" variant="ghost" onClick={closeCompose}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={busy || !token}>
                {busy ? "Publishing…" : "Publish event"}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
