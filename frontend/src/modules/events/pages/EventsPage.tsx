"use client";

import "@/styles/05-feed.css";
import "@/styles/07-chat.css";

import { FormEvent, useMemo, useRef, useState } from "react";
import { api, type EventItem } from "@/shared/services/api-client";
import {
  useServiceBoardDistrictScope,
  useServiceBoardShareDeepLink,
  useServiceBoardState,
} from "@/shared/hooks/useServiceBoard";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { canManageReporters } from "@/shared/utils/roles";
import { ServiceBoardPage } from "@/shared/components/ServiceBoardPage";
import { MissingDistrictPrompt } from "@/shared/components/MissingDistrictPrompt";
import type { Locale } from "@/shared/types/models";
import {
  Banner,
  Button,
  Card,
  Chip,
  DateField,
  ImageUploadField,
  LoadMoreBar,
  MediaGallery,
  SearchField,
  ServiceBoardBody,
  TextArea,
  TextField,
} from "@/shared/components/ui";

function eventMedia(event: { mediaUrls?: string[]; mediaUrl?: string }) {
  return event.mediaUrls?.length
    ? event.mediaUrls
    : event.mediaUrl
      ? [event.mediaUrl]
      : [];
}

async function shareListing(
  event: {
    id: string;
    title: string;
    description: string;
    venue?: string;
    location: { district: string; village?: string; mandal?: string };
  },
  locale: Locale,
) {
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
  if (result === "shared" || result === "whatsapp") return t(locale, "sharedOnWhatsApp");
  if (result === "copied") return t(locale, "copiedDistrictLink");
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
  locale,
  isSample,
}: {
  title: string;
  description: string;
  venue: string;
  startsAt: string;
  place?: string;
  mediaUrls?: string[];
  expanded?: boolean;
  locale: Locale;
  isSample?: boolean;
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
        <h2 className="card-title mt-1.5">
          {isSample ? (
            <Chip tone="neutral" className="mr-2">
              {t(locale, "sample")}
            </Chip>
          ) : null}
          {title || t(locale, "untitledEvent")}
        </h2>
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
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const nextCursorRef = useRef<string | null>(null);
  const [q, setQ] = useState("");
  const [composeOpen, setComposeOpen] = useState(false);
  const { loading, setLoading, error, setError, status, setStatus } =
    useServiceBoardState();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [venue, setVenue] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [framedUrls, setFramedUrls] = useState<string[]>([]);
  const [uploadReset, setUploadReset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [reportId, setReportId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("");
  const isAdmin = canManageReporters(user);

  function canManageEvent(event: EventItem) {
    if (!user) return false;
    if (isAdmin) return true;
    return Boolean(event.organizerId && event.organizerId === user.id);
  }

  function toLocalInput(iso: string) {
    const date = new Date(iso);
    if (Number.isNaN(+date)) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function startEdit(event: EventItem) {
    setEditingId(event.id);
    setComposeOpen(true);
    setTitle(event.title);
    setDescription(event.description);
    setVenue(event.venue);
    setStartsAt(toLocalInput(event.startsAt));
    setFramedUrls([]);
    setReportId(null);
  }

  async function load() {
    const district = user?.location.district;
    if (!district) {
      setEvents([]);
      nextCursorRef.current = null;
      setHasMore(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const query = `?district=${encodeURIComponent(district)}`;
      const data = await api.events(token, query);
      setEvents(data.events);
      nextCursorRef.current = data.nextCursor || null;
      setHasMore(Boolean(data.hasMore && data.nextCursor));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoadEvents"));
    } finally {
      setLoading(false);
    }
  }

  async function loadMoreEvents() {
    const district = user?.location.district;
    const cursor = nextCursorRef.current;
    if (!district || !cursor || loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const query = `?district=${encodeURIComponent(district)}&cursor=${encodeURIComponent(cursor)}`;
      const data = await api.events(token, query);
      setEvents((prev) => {
        const seen = new Set(prev.map((e) => e.id));
        return [...prev, ...data.events.filter((e) => !seen.has(e.id))];
      });
      nextCursorRef.current = data.nextCursor || null;
      setHasMore(Boolean(data.hasMore && data.nextCursor));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoadMoreEvents"));
    } finally {
      setLoadingMore(false);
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

  useServiceBoardDistrictScope(user?.location.district, () => void load());

  useServiceBoardShareDeepLink(events, loading, {
    onOpenId: setExpandedId,
    setStatus,
    openedMessage: t(locale, "openedSharedEvent"),
  });

  function closeCompose() {
    setComposeOpen(false);
    setEditingId(null);
    setTitle("");
    setDescription("");
    setVenue("");
    setStartsAt("");
    setFramedUrls([]);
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
      const payload = {
        title,
        description,
        venue,
        startsAt: new Date(startsAt).toISOString(),
        ...(mediaUrls.length ? { mediaUrls, mediaUrl: mediaUrls[0] } : {}),
      };
      if (editingId) {
        const { event } = await api.updateEvent(token, editingId, payload);
        setEvents((prev) =>
          prev
            .map((row) => (row.id === editingId ? event : row))
            .sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt)),
        );
        closeCompose();
        setUploadReset((n) => n + 1);
        setStatus(t(locale, "eventUpdated"));
      } else {
        const { event } = await api.createEvent(token, payload);
        setEvents((prev) =>
          [...prev, event].sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt)),
        );
        closeCompose();
        setUploadReset((n) => n + 1);
        setStatus(t(locale, "eventPublishedFeed"));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotCreateEvent"));
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(event: EventItem) {
    if (!token) return;
    if (!window.confirm(t(locale, "deleteEventConfirm"))) return;
    setBusy(true);
    setError("");
    try {
      await api.deleteEvent(token, event.id);
      setEvents((prev) => prev.filter((row) => row.id !== event.id));
      if (editingId === event.id) closeCompose();
      setStatus(t(locale, "eventDeleted"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotDeleteEvent"));
    } finally {
      setBusy(false);
    }
  }

  async function onRsvp(event: EventItem, status: "going" | "maybe" | "none") {
    if (!token) return;
    setBusy(true);
    setError("");
    try {
      const next = event.myRsvp === status ? "none" : status;
      const { event: updated } = await api.rsvpEvent(token, event.id, next);
      setEvents((prev) => prev.map((row) => (row.id === event.id ? updated : row)));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotUpdateRsvp"));
    } finally {
      setBusy(false);
    }
  }

  async function onReport() {
    if (!token || !reportId || reportReason.trim().length < 3) return;
    setBusy(true);
    setError("");
    try {
      await api.reportEvent(token, reportId, reportReason.trim());
      setReportId(null);
      setReportReason("");
      setStatus(t(locale, "eventReported"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotReportEvent"));
    } finally {
      setBusy(false);
    }
  }

  const placeLabel = user?.location.village || user?.location.district || "";

  return (
    <ServiceBoardPage
      title={t(locale, "events")}
      subtitle={t(locale, "eventsSubtitle")}
      error={error}
      errorTitle={t(locale, "events")}
      status={status}
      onRetry={() => void load()}
      actions={
        token ? (
          <Button type="button" size="sm" onClick={() => setComposeOpen(true)}>
            {t(locale, "createEvent")}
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
              placeholder={t(locale, "searchEvents")}
            />
          </div>
          <p className="meta service-board-count">
            {loading ? t(locale, "loading") : `${visible.length} ${t(locale, "upcoming")}`}
            {placeLabel ? ` · ${placeLabel}` : ""}
          </p>
        </div>
      }
    >
      {user && !user.location.district ? (
        <MissingDistrictPrompt locale={locale} />
      ) : (
      <>
      <ServiceBoardBody
        loading={loading}
        isEmpty={!visible.length && !composeOpen}
        emptyTitle={events.length ? t(locale, "noEventsMatch") : t(locale, "noUpcomingEvents")}
        emptyDescription={
          events.length
            ? t(locale, "eventsSearchHint")
            : t(locale, "eventsEmptyHint")
        }
        emptyAction={
          events.length ? (
            <Button type="button" size="sm" variant="ghost" onClick={() => setQ("")}>
              {t(locale, "clearSearch")}
            </Button>
          ) : token ? (
            <Button type="button" size="sm" onClick={() => setComposeOpen(true)}>
              {t(locale, "createEvent")}
            </Button>
          ) : undefined
        }
      >
        <div className="card-grid cols-3 service-board-grid">
          {visible.map((event) => {
            const open = expandedId === event.id;
            return (
              <Card key={event.id} className="service-board-card" itemId={event.id}>
                <span className="service-board-chip service-board-chip--event">{t(locale, "eventChip")}</span>
                <EventCardBody
                  title={event.title}
                  description={event.description}
                  venue={event.venue}
                  startsAt={event.startsAt}
                  place={event.location.village || event.location.district}
                  mediaUrls={eventMedia(event)}
                  expanded={open}
                  locale={locale}
                  isSample={event.isSample}
                />
                <p className="meta">
                  {event.goingCount || 0} {t(locale, "goingCount")}
                  {" · "}
                  {event.maybeCount || 0} {t(locale, "maybeCount")}
                </p>
                <div className="service-board-actions">
                  {event.description.length > 120 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setExpandedId(open ? null : event.id)}
                    >
                      {open ? t(locale, "showLess") : t(locale, "readMore")}
                    </Button>
                  )}
                  {token && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant={event.myRsvp === "going" ? "primary" : "tonal"}
                        disabled={busy}
                        onClick={() => void onRsvp(event, "going")}
                      >
                        {t(locale, "going")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={event.myRsvp === "maybe" ? "primary" : "ghost"}
                        disabled={busy}
                        onClick={() => void onRsvp(event, "maybe")}
                      >
                        {t(locale, "maybeGoing")}
                      </Button>
                    </>
                  )}
                  {canManageEvent(event) && (
                    <Button type="button" size="sm" variant="tonal" onClick={() => startEdit(event)}>
                      {t(locale, "editEvent")}
                    </Button>
                  )}
                  {canManageEvent(event) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void onDelete(event)}
                    >
                      {t(locale, "delete")}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="tonal"
                    onClick={() =>
                      void shareListing(event, locale).then((msg) => msg && setStatus(msg))
                    }
                  >
                    {t(locale, "share")}
                  </Button>
                  {token && !canManageEvent(event) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setReportId(event.id);
                        setReportReason("");
                      }}
                    >
                      {t(locale, "reportEvent")}
                    </Button>
                  )}
                </div>
                {reportId === event.id && (
                  <div className="mt-3 grid gap-2">
                    <TextField
                      size="sm"
                      label={t(locale, "reportEventReason")}
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value)}
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy || reportReason.trim().length < 3}
                        onClick={() => void onReport()}
                      >
                        {t(locale, "sendReport")}
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setReportId(null)}>
                        {t(locale, "cancel")}
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      </ServiceBoardBody>
      {!loading && (
        <LoadMoreBar
          hasMore={hasMore}
          loading={loadingMore}
          onLoadMore={() => void loadMoreEvents()}
          locale={locale}
        />
      )}
      </>
      )}

      {composeOpen && (
        <div className="compose-sheet" role="dialog" aria-modal="true">
          <button
            type="button"
            className="compose-backdrop"
            aria-label={t(locale, "close")}
            onClick={closeCompose}
          />
          <form className="compose-panel glass" onSubmit={createEvent}>
            <div className="panel-head">
              <h2 className="section-label">
                {editingId ? t(locale, "editEvent") : t(locale, "createEvent")}
              </h2>
              <button type="button" className="nav-back" aria-label={t(locale, "close")} onClick={closeCompose}>
                ✕
              </button>
            </div>
            <p className="compose-lead meta">{t(locale, "eventComposeLead")}</p>
            <div className="compose-body">
              {error && composeOpen && (
                <Banner tone="danger" size="sm" title={t(locale, "couldNotCreate")}>
                  {error}
                </Banner>
              )}
              <div className="form-section">
                <p className="form-section-title">{t(locale, "eventDetails")}</p>
                <div className="field-grid cols-2">
                  <TextField
                    size="sm"
                    label={t(locale, "title")}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                  <TextField
                    size="sm"
                    label={t(locale, "venue")}
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                    required
                  />
                  <DateField
                    className="span-2"
                    label={t(locale, "startsAt")}
                    value={startsAt}
                    onChange={(e) => setStartsAt(e.target.value)}
                    required
                  />
                  <TextArea
                    className="span-2"
                    size="sm"
                    label={t(locale, "description")}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    minLength={5}
                    required
                    rows={3}
                  />
                </div>
              </div>
              <div className="form-section">
                <p className="form-section-title">{t(locale, "photosOptional")}</p>
                <ImageUploadField
                  label={t(locale, "eventPhotos")}
                  maxImages={4}
                  resetKey={uploadReset}
                  onFramedUrlsChange={setFramedUrls}
                />
              </div>
            </div>
            <div className="compose-actions">
              <Button type="button" size="sm" variant="ghost" onClick={closeCompose}>
                {t(locale, "cancel")}
              </Button>
              <Button type="submit" size="sm" disabled={busy || !token}>
                {busy
                  ? t(locale, "working")
                  : editingId
                    ? t(locale, "saveEvent")
                    : t(locale, "publishEvent")}
              </Button>
            </div>
          </form>
        </div>
      )}
    </ServiceBoardPage>
  );
}
