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
  EmptyState,
  ImageUploadField,
  MediaGallery,
  PageHeader,
  Panel,
  SearchField,
  Skeleton,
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

async function shareListing(title: string, detail: string) {
  const text = `${title}\n\n${detail}\n\n— Akasavani Events`;
  try {
    if (typeof navigator !== "undefined" && navigator.share) {
      await navigator.share({ title, text });
      return "Shared";
    }
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return "Copied";
    }
  } catch {
    /* cancelled */
  }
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
    setLoading(true);
    setError("");
    try {
      const query = user?.location.district
        ? `?district=${encodeURIComponent(user.location.district)}`
        : "";
      const data = await api.events(query);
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

      <Panel className="service-board-toolbar">
        <SearchField
          value={q}
          onChange={setQ}
          onSearch={() => undefined}
          placeholder="Search events or venues"
          buttonLabel="Search"
        />
        <p className="meta service-board-count !mt-2">
          {loading ? "Loading…" : `${visible.length} upcoming`}
          {placeLabel ? ` · ${placeLabel}` : ""}
        </p>
      </Panel>

      {loading ? (
        <div className="card-grid cols-3 service-board-grid" aria-busy>
          {[0, 1, 2].map((i) => (
            <Card key={i} className="service-board-card service-board-skel">
              <Skeleton className="h-36 w-full" />
              <Skeleton className="mt-3 h-5 w-3/4" />
              <Skeleton lines={2} className="mt-2" />
            </Card>
          ))}
        </div>
      ) : (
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
                      void shareListing(
                        event.title,
                        [event.venue, event.description].filter(Boolean).join(" · "),
                      ).then((msg) => msg && setStatus(msg))
                    }
                  >
                    Share
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {!loading && !visible.length && !composeOpen && (
        <EmptyState
          title={events.length ? "No events match your search" : "No upcoming events yet"}
          description={
            events.length
              ? "Try another keyword or clear the search."
              : "Create one to get started — it will also appear in the local feed."
          }
          action={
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
        />
      )}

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
