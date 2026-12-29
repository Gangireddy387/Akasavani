"use client";

import { Landmark, X } from "lucide-react";
import "@/styles/05-feed.css";
import "@/styles/07-chat.css";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { api, type CivicReport, type CivicReportUpdate } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t, tf } from "@/shared/i18n/translations";
import { canManageReporters } from "@/shared/utils/roles";
import { useServiceBoardShareDeepLink } from "@/shared/hooks/useServiceBoard";
import { MissingDistrictPrompt } from "@/shared/components/MissingDistrictPrompt";
import { promptSignIn } from "@/shared/guest/signInPrompt";
import type { Locale } from "@/shared/types/models";
import {
  Banner,
  Button,
  Card,
  Chip,
  ImageUploadField,
  LoadMoreBar,
  MediaGallery,
  PageHeader,
  Select,
  ServiceBoardBody,
  TextArea,
  TextField,
  Toast,
} from "@/shared/components/ui";
import { LinkedText } from "@/shared/components/LinkedText";

const categoryValues = ["roads", "water", "electricity", "sanitation", "safety", "other"] as const;
const statusValues = ["open", "in_progress", "resolved", "closed"] as const;

function statusTone(status: string): "primary" | "tertiary" | "success" | "neutral" {
  if (status === "resolved") return "success";
  if (status === "in_progress") return "primary";
  if (status === "closed") return "neutral";
  return "tertiary";
}

function civicCategoryLabel(locale: Locale, category: string) {
  return (categoryValues as readonly string[]).includes(category)
    ? t(locale, category as (typeof categoryValues)[number])
    : category;
}

function civicStatusLabel(locale: Locale, status: string) {
  if (status === "in_progress") return t(locale, "inProgress");
  if (status === "open" || status === "resolved" || status === "closed") {
    return t(locale, status);
  }
  return status.replace("_", " ");
}

function reportMedia(report: { mediaUrls?: string[]; mediaUrl?: string }) {
  return report.mediaUrls?.length
    ? report.mediaUrls
    : report.mediaUrl
      ? [report.mediaUrl]
      : [];
}

function CivicCardBody({
  title,
  description,
  category,
  status,
  place,
  mediaUrls,
  expanded,
  reporterName,
  locale,
}: {
  title: string;
  description: string;
  category: string;
  status: string;
  place?: string;
  mediaUrls?: string[];
  expanded?: boolean;
  reporterName?: string;
  locale: Locale;
}) {
  return (
    <>
      <MediaGallery urls={mediaUrls} className="story-media-bleed" />
      <div className="story-body">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="primary" className="uppercase">
            {civicCategoryLabel(locale, category)}
          </Chip>
          <Chip tone={statusTone(status)} className="uppercase">
            {civicStatusLabel(locale, status)}
          </Chip>
        </div>
        <h2 className="card-title mt-2.5">{title || t(locale, "untitledReport")}</h2>
        {description && (
          <LinkedText className={`body-text ${expanded ? "" : "line-clamp-3"}`} text={description} />
        )}
        {place && <p className="meta">{place}</p>}
        {reporterName && <p className="meta">{tf(locale, "reportedBy", { name: reporterName })}</p>}
      </div>
    </>
  );
}

export default function CivicPage() {
  const { token, user, locale, place } = useAuth();
  const categories = categoryValues.map((value) => ({ value, label: t(locale, value) }));
  const statusOptions = statusValues.map((value) => ({
    value,
    label: civicStatusLabel(locale, value),
  }));
  const [board, setBoard] = useState<"nearby" | "mine">("nearby");
  const [reports, setReports] = useState<CivicReport[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const nextCursorRef = useRef<string | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("roads");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [framedUrls, setFramedUrls] = useState<string[]>([]);
  const [uploadReset, setUploadReset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [updatesById, setUpdatesById] = useState<Record<string, CivicReportUpdate[]>>({});
  const [followNote, setFollowNote] = useState("");
  const [followUrls, setFollowUrls] = useState<string[]>([]);
  const [followReset, setFollowReset] = useState(0);
  const [followBusy, setFollowBusy] = useState(false);
  const isManager = canManageReporters(user);

  async function load() {
    const district = place?.district;
    if (board === "mine") {
      if (!token) {
        setReports([]);
        nextCursorRef.current = null;
        setHasMore(false);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError("");
      try {
        const data = await api.civicMine(token);
        setReports(data.reports);
        nextCursorRef.current = null;
        setHasMore(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : t(locale, "couldNotLoad"));
      } finally {
        setLoading(false);
      }
      return;
    }
    if (!district) {
      setReports([]);
      nextCursorRef.current = null;
      setHasMore(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const query = `?district=${encodeURIComponent(district)}`;
      const data = await api.civic(token, query);
      setReports(data.reports);
      nextCursorRef.current = data.nextCursor || null;
      setHasMore(Boolean(data.hasMore && data.nextCursor));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoad"));
    } finally {
      setLoading(false);
    }
  }

  async function loadMoreReports() {
    const district = place?.district;
    const cursor = nextCursorRef.current;
    if (board !== "nearby" || !district || !cursor || loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const query = `?district=${encodeURIComponent(district)}&cursor=${encodeURIComponent(cursor)}`;
      const data = await api.civic(token, query);
      setReports((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...data.reports.filter((r) => !seen.has(r.id))];
      });
      nextCursorRef.current = data.nextCursor || null;
      setHasMore(Boolean(data.hasMore && data.nextCursor));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoadMore"));
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place?.district, board, token]);

  useServiceBoardShareDeepLink(reports, loading, {
    onOpenId: (id) => {
      if (expandedId !== id) void openReport(id);
    },
    setStatus,
    openedMessage: t(locale, "openedSharedCivic"),
  });

  const visible = useMemo(() => {
    return reports.filter((r) => {
      if (filterCategory && r.category !== filterCategory) return false;
      if (filterStatus && r.status !== filterStatus) return false;
      return true;
    });
  }, [reports, filterCategory, filterStatus]);

  function closeCompose() {
    setComposeOpen(false);
    setError("");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const mediaUrls: string[] = [];
      for (let i = 0; i < framedUrls.length; i++) {
        const uploaded = await api.uploadImage(
          token,
          framedUrls[i],
          `civic-${Date.now()}-${i}`,
        );
        mediaUrls.push(uploaded.url);
      }
      const { report } = await api.createCivic(token, {
        title,
        description,
        category,
        ...(mediaUrls.length ? { mediaUrls, mediaUrl: mediaUrls[0] } : {}),
      });
      setReports((prev) => [report, ...prev]);
      setTitle("");
      setDescription("");
      setFramedUrls([]);
      setUploadReset((n) => n + 1);
      setComposeOpen(false);
      setStatus(t(locale, "reportSubmittedFollow"));
      setBoard("mine");
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotSubmit"));
    } finally {
      setBusy(false);
    }
  }

  async function openReport(id: string) {
    if (expandedId === id) {
      setExpandedId(null);
      setFollowNote("");
      setFollowUrls([]);
      return;
    }
    setExpandedId(id);
    setFollowNote("");
    setFollowUrls([]);
    setFollowReset((n) => n + 1);
    try {
      const data = await api.civicDetail(token, id);
      setReports((prev) => prev.map((r) => (r.id === id ? { ...r, ...data.report } : r)));
      setUpdatesById((prev) => ({ ...prev, [id]: data.updates || [] }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoadFollowUp"));
    }
  }

  async function changeStatus(id: string, next: string) {
    if (!token || !isManager || busyId) return;
    setBusyId(id);
    setError("");
    try {
      const { report, updates } = await api.updateCivicStatus(token, id, next);
      setReports((prev) => prev.map((r) => (r.id === report.id ? { ...r, ...report } : r)));
      if (updates) setUpdatesById((prev) => ({ ...prev, [id]: updates }));
      setStatus(`${t(locale, "status")} → ${civicStatusLabel(locale, report.status)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotUpdateStatus"));
    } finally {
      setBusyId(null);
    }
  }

  async function submitFollowUp(id: string) {
    if (!token || followBusy || followNote.trim().length < 2) return;
    setFollowBusy(true);
    setError("");
    try {
      const mediaUrls: string[] = [];
      for (let i = 0; i < followUrls.length; i++) {
        const uploaded = await api.uploadImage(
          token,
          followUrls[i],
          `civic-follow-${Date.now()}-${i}`,
        );
        mediaUrls.push(uploaded.url);
      }
      const { updates } = await api.addCivicUpdate(token, id, {
        body: followNote.trim(),
        ...(mediaUrls.length ? { mediaUrls, mediaUrl: mediaUrls[0] } : {}),
      });
      setUpdatesById((prev) => ({ ...prev, [id]: updates || [] }));
      setFollowNote("");
      setFollowUrls([]);
      setFollowReset((n) => n + 1);
      setStatus(t(locale, "followUpPosted"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotPostFollowUp"));
    } finally {
      setFollowBusy(false);
    }
  }

  const placeLabel = [place?.village || place?.mandal, place?.district]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="page-stack service-board">
      <PageHeader
        title={t(locale, "civic")}
        subtitle={t(locale, "civicSubtitle")}
        actions={
          <Button
            type="button"
            size="sm"
            onClick={() => (token ? setComposeOpen(true) : promptSignIn("post"))}
          >
            {`+ ${t(locale, "openIssue")}`}
          </Button>
        }
        toolbar={
          <div className="service-board-toolbar">
            <div className="service-board-filters" role="group" aria-label={t(locale, "civicBoard")}>
              <button
                type="button"
                className={`service-filter-chip ${board === "nearby" ? "is-active" : ""}`}
                onClick={() => setBoard("nearby")}
              >
                {t(locale, "nearby")}
              </button>
              {token && (
                <button
                  type="button"
                  className={`service-filter-chip ${board === "mine" ? "is-active" : ""}`}
                  onClick={() => setBoard("mine")}
                >
                  {t(locale, "myReports")}
                </button>
              )}
            </div>
            <div
              className="service-board-filters"
              role="group"
              aria-label={t(locale, "filterReports")}
            >
              <button
                type="button"
                className={`service-filter-chip ${!filterCategory ? "is-active" : ""}`}
                onClick={() => setFilterCategory("")}
              >
                {t(locale, "allTypes")}
              </button>
              {categories.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  className={`service-filter-chip ${filterCategory === c.value ? "is-active" : ""}`}
                  onClick={() => setFilterCategory(c.value)}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="service-board-filters" role="group" aria-label={t(locale, "filterByStatus")}>
              <button
                type="button"
                className={`service-filter-chip ${!filterStatus ? "is-active" : ""}`}
                onClick={() => setFilterStatus("")}
              >
                {t(locale, "allStatus")}
              </button>
              {statusOptions.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  className={`service-filter-chip ${filterStatus === s.value ? "is-active" : ""}`}
                  onClick={() => setFilterStatus(s.value)}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <p className="meta service-board-count">
              {loading
                ? t(locale, "loading")
                : `${visible.length} ${
                    visible.length === 1 ? t(locale, "reportOne") : t(locale, "reportMany")
                  }`}
              {board === "nearby" && placeLabel ? ` · ${placeLabel}` : ""}
            </p>
          </div>
        }
      />

      {error && (
        <Banner tone="danger" size="sm" title={t(locale, "civic")}>
          <div className="flex flex-wrap items-center gap-2">
            <span>{error}</span>
            <Button type="button" size="sm" variant="ghost" onClick={() => void load()}>
              {t(locale, "retry")}
            </Button>
          </div>
        </Banner>
      )}
      {status && <Toast tone="success">{status}</Toast>}

      {user && !user.location.district && board === "nearby" ? (
        <MissingDistrictPrompt locale={locale} />
      ) : (
      <>
      <ServiceBoardBody
        emptyIcon={Landmark}
        loading={loading}
        isEmpty={!visible.length}
        emptyTitle={
          board === "mine"
            ? reports.length
              ? t(locale, "noReportsMatch")
              : t(locale, "noFiledReport")
            : reports.length
              ? t(locale, "noReportsMatch")
              : t(locale, "noCivicReportsYet")
        }
        emptyDescription={
          board === "mine"
            ? t(locale, "myReportsHint")
            : reports.length
              ? t(locale, "clearFiltersHint")
              : t(locale, "civicEmptyHint")
        }
        emptyAction={
          !reports.length ? (
            <Button
              type="button"
              size="sm"
              onClick={() => (token ? setComposeOpen(true) : promptSignIn("post"))}
            >
              {`+ ${t(locale, "openIssue")}`}
            </Button>
          ) : reports.length ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setFilterCategory("");
                setFilterStatus("");
              }}
            >
              {t(locale, "clearFilters")}
            </Button>
          ) : undefined
        }
      >
        <div className="card-grid cols-3 service-board-grid">
          {visible.map((report) => {
            const open = expandedId === report.id;
            const mine = Boolean(user?.id && report.userId === user.id);
            const canFollow =
              Boolean(token) &&
              (mine || isManager) &&
              (report.status !== "closed" || isManager);
            const updates = updatesById[report.id] || [];
            return (
              <Card key={report.id} className="service-board-card" itemId={report.id}>
                <span className="service-board-chip service-board-chip--civic">
                  {civicCategoryLabel(locale, report.category)}
                </span>
                <CivicCardBody
                  title={report.title}
                  description={report.description}
                  category={report.category}
                  status={report.status}
                  place={`${report.location.village || report.location.mandal}, ${report.location.district}`}
                  mediaUrls={reportMedia(report)}
                  expanded={open}
                  reporterName={report.reporterName}
                  locale={locale}
                />
                <div className="service-board-actions">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => void openReport(report.id)}
                  >
                    {open ? t(locale, "showLess") : t(locale, "followUp")}
                  </Button>
                </div>
                {isManager && (
                  <div className="mt-3 max-w-xs">
                    <Select
                      size="sm"
                      label={t(locale, "updateStatus")}
                      disabled={busyId === report.id}
                      value={
                        statusOptions.some((o) => o.value === report.status)
                          ? report.status
                          : "open"
                      }
                      onChange={(e) => void changeStatus(report.id, e.target.value)}
                      options={statusOptions}
                    />
                  </div>
                )}
                {open && (
                  <div className="mt-3">
                    {updates.length === 0 ? (
                      <p className="meta">{t(locale, "noFollowUpYet")}</p>
                    ) : (
                      <ul className="grid gap-2">
                        {updates.map((item) => (
                          <li key={item.id}>
                            <p className="meta !mt-0">
                              {item.authorName || t(locale, "update")}
                              {item.kind === "status" && item.status
                                ? ` · ${civicStatusLabel(locale, item.status)}`
                                : ""}
                            </p>
                            <LinkedText className="body-text" text={item.body} />
                            <MediaGallery
                              urls={
                                item.mediaUrls?.length
                                  ? item.mediaUrls
                                  : item.mediaUrl
                                    ? [item.mediaUrl]
                                    : []
                              }
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                    {canFollow && (
                      <div className="mt-3 grid gap-2">
                        <TextArea
                          size="sm"
                          label={t(locale, "addFollowUp")}
                          value={followNote}
                          onChange={(e) => setFollowNote(e.target.value)}
                          rows={2}
                          placeholder={t(locale, "followUpPlaceholder")}
                        />
                        <ImageUploadField
                          label={t(locale, "followUpPhotos")}
                          maxImages={2}
                          resetKey={followReset}
                          onFramedUrlsChange={setFollowUrls}
                          removeLabel={t(locale, "removePhoto")}
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={followBusy || followNote.trim().length < 2}
                          onClick={() => void submitFollowUp(report.id)}
                        >
                          {followBusy ? t(locale, "working") : t(locale, "postFollowUp")}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      </ServiceBoardBody>
      {!loading && (
        <LoadMoreBar
          hasMore={board === "nearby" && hasMore}
          loading={loadingMore}
          onLoadMore={() => void loadMoreReports()}
          locale={locale}
        />
      )}
      </>
      )}

      {composeOpen && token && (
        <div className="compose-sheet" role="dialog" aria-modal="true">
          <button
            type="button"
            className="compose-backdrop"
            aria-label={t(locale, "close")}
            onClick={closeCompose}
          />
          <form className="compose-panel glass" onSubmit={submit}>
            <div className="panel-head">
              <h2 className="section-label">{t(locale, "openIssue")}</h2>
              <button type="button" className="nav-back" aria-label={t(locale, "close")} onClick={closeCompose}>
                <X size={20} strokeWidth={2} aria-hidden />
              </button>
            </div>
            <p className="compose-lead meta">{t(locale, "civicComposeLead")}</p>
            <div className="compose-body">
              <div className="form-section">
                <p className="form-section-title">{t(locale, "issueSection")}</p>
                <div className="field-grid cols-2">
                  <Select
                    size="sm"
                    label={t(locale, "category")}
                    options={categories}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  />
                  <TextField
                    size="sm"
                    label={t(locale, "issueTitle")}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                  <TextArea
                    className="span-2"
                    size="sm"
                    label={t(locale, "details")}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t(locale, "civicDetailsPlaceholder")}
                    required
                    rows={3}
                  />
                </div>
              </div>
              <div className="form-section">
                <p className="form-section-title">{t(locale, "photosOptional")}</p>
                <ImageUploadField
                  label={t(locale, "photosOfIssue")}
                  maxImages={4}
                  resetKey={uploadReset}
                  onFramedUrlsChange={setFramedUrls}
                  removeLabel={t(locale, "removePhoto")}
                />
              </div>
            </div>
            <div className="compose-actions">
              <Button type="button" size="sm" variant="ghost" onClick={closeCompose}>
                {t(locale, "cancel")}
              </Button>
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? t(locale, "submitting") : t(locale, "submitReport")}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
