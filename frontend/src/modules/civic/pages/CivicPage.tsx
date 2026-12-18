"use client";

import "@/styles/05-feed.css";
import "@/styles/07-chat.css";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { api, type CivicReport } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { canManageReporters } from "@/shared/utils/roles";
import {
  Banner,
  Button,
  Card,
  Chip,
  ImageUploadField,
  MediaGallery,
  PageHeader,
  Select,
  ServiceBoardBody,
  TextArea,
  TextField,
  Toast,
} from "@/shared/components/ui";

const categories = [
  { value: "roads", label: "Roads" },
  { value: "water", label: "Water" },
  { value: "electricity", label: "Electricity" },
  { value: "sanitation", label: "Sanitation" },
  { value: "safety", label: "Safety" },
  { value: "other", label: "Other" },
];

const statusOptions = [
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In progress" },
  { value: "resolved", label: "Resolved" },
  { value: "closed", label: "Closed" },
];

function statusTone(status: string): "primary" | "tertiary" | "success" | "neutral" {
  if (status === "resolved") return "success";
  if (status === "in_progress") return "primary";
  if (status === "closed") return "neutral";
  return "tertiary";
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
}: {
  title: string;
  description: string;
  category: string;
  status: string;
  place?: string;
  mediaUrls?: string[];
  expanded?: boolean;
}) {
  return (
    <>
      <MediaGallery urls={mediaUrls} className="story-media-bleed" />
      <div className="story-body">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="primary" className="uppercase">
            {category}
          </Chip>
          <Chip tone={statusTone(status)} className="uppercase">
            {status.replace("_", " ")}
          </Chip>
        </div>
        <h2 className="card-title mt-2.5">{title || "Untitled report"}</h2>
        {description && (
          <p className={`body-text ${expanded ? "" : "line-clamp-3"}`}>{description}</p>
        )}
        {place && <p className="meta">{place}</p>}
      </div>
    </>
  );
}

export default function CivicPage() {
  const { token, user, locale } = useAuth();
  const [reports, setReports] = useState<CivicReport[]>([]);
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
  const isManager = canManageReporters(user);

  async function load() {
    const district = user?.location.district;
    if (!district) {
      setReports([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const query = `?district=${encodeURIComponent(district)}`;
      const data = await api.civic(token, query);
      setReports(data.reports);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.location.district]);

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
      setStatus("Report submitted");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit");
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(id: string, next: string) {
    if (!token || !isManager || busyId) return;
    setBusyId(id);
    setError("");
    try {
      const { report } = await api.updateCivicStatus(token, id, next);
      setReports((prev) => prev.map((r) => (r.id === report.id ? report : r)));
      setStatus(`Status → ${report.status.replace("_", " ")}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update status");
    } finally {
      setBusyId(null);
    }
  }

  const placeLabel = [
    user?.location.village || user?.location.mandal,
    user?.location.district,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="page-stack service-board">
      <PageHeader
        title={t(locale, "civic")}
        subtitle="Public grievance desk — report roads, water, power, and safety issues nearby."
        actions={
          token ? (
            <Button
              type="button"
              size="sm"
              onClick={() => setComposeOpen(true)}
            >
              {`+ ${t(locale, "openIssue")}`}
            </Button>
          ) : undefined
        }
        toolbar={
          <div className="service-board-toolbar">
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
            <div className="service-board-filters" role="group" aria-label="Filter by status">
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
                ? "Loading…"
                : `${visible.length} report${visible.length === 1 ? "" : "s"}`}
              {placeLabel ? ` · ${placeLabel}` : ""}
            </p>
          </div>
        }
      />

      {error && (
        <Banner tone="danger" size="sm" title="Civic">
          <div className="flex flex-wrap items-center gap-2">
            <span>{error}</span>
            <Button type="button" size="sm" variant="ghost" onClick={() => void load()}>
              {t(locale, "retry")}
            </Button>
          </div>
        </Banner>
      )}
      {status && <Toast tone="success">{status}</Toast>}

      <ServiceBoardBody
        loading={loading}
        isEmpty={!visible.length}
        emptyTitle={reports.length ? "No reports match filters" : "No civic reports yet"}
        emptyDescription={
          reports.length
            ? "Clear filters to see every report in your district."
            : "Report a local issue — roads, water, power, and more."
        }
        emptyAction={
          token && !reports.length ? (
            <Button type="button" size="sm" onClick={() => setComposeOpen(true)}>
              + Report an issue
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
            return (
              <Card key={report.id} className="service-board-card">
                <span className="service-board-chip service-board-chip--civic">
                  {report.category}
                </span>
                <CivicCardBody
                  title={report.title}
                  description={report.description}
                  category={report.category}
                  status={report.status}
                  place={`${report.location.village || report.location.mandal}, ${report.location.district}`}
                  mediaUrls={reportMedia(report)}
                  expanded={open}
                />
                <div className="service-board-actions">
                  {report.description.length > 120 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setExpandedId(open ? null : report.id)}
                    >
                      {open ? t(locale, "showLess") : t(locale, "readMore")}
                    </Button>
                  )}
                </div>
                {isManager && (
                  <div className="mt-3 max-w-xs">
                    <Select
                      size="sm"
                      label="Update status"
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
              </Card>
            );
          })}
        </div>
      </ServiceBoardBody>

      {composeOpen && token && (
        <div className="compose-sheet" role="dialog" aria-modal="true">
          <button
            type="button"
            className="compose-backdrop"
            aria-label="Close"
            onClick={closeCompose}
          />
          <form className="compose-panel glass" onSubmit={submit}>
            <div className="panel-head">
              <h2 className="section-label">{t(locale, "openIssue")}</h2>
              <button type="button" className="nav-back" aria-label="Close" onClick={closeCompose}>
                ✕
              </button>
            </div>
            <p className="compose-lead meta">Roads, water, power, and other local problems.</p>
            <div className="compose-body">
              <div className="form-section">
                <p className="form-section-title">Issue</p>
                <div className="field-grid cols-2">
                  <Select
                    size="sm"
                    label="Category"
                    options={categories}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  />
                  <TextField
                    size="sm"
                    label="Issue title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                  <TextArea
                    className="span-2"
                    size="sm"
                    label="Details"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe the problem and a nearby landmark"
                    required
                    rows={3}
                  />
                </div>
              </div>
              <div className="form-section">
                <p className="form-section-title">Photos (optional)</p>
                <ImageUploadField
                  label="Photos of issue"
                  maxImages={4}
                  resetKey={uploadReset}
                  onFramedUrlsChange={setFramedUrls}
                  removeLabel="Remove photo"
                />
              </div>
            </div>
            <div className="compose-actions">
              <Button type="button" size="sm" variant="ghost" onClick={closeCompose}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? "Submitting…" : "Submit report"}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
