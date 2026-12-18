"use client";

import { FormEvent, useEffect, useState } from "react";
import { api, type Job } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { canManageReporters } from "@/shared/utils/roles";
import {
  Banner,
  Button,
  Card,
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

function jobMedia(job: { mediaUrls?: string[]; mediaUrl?: string }) {
  return job.mediaUrls?.length
    ? job.mediaUrls
    : job.mediaUrl
      ? [job.mediaUrl]
      : [];
}

async function shareListing(title: string, detail: string) {
  const text = `${title}\n\n${detail}\n\n— Akasavani Jobs`;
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

function JobCardBody({
  title,
  company,
  salary,
  description,
  place,
  mediaUrls,
  expanded,
}: {
  title: string;
  company: string;
  salary?: string;
  description: string;
  place?: string;
  mediaUrls?: string[];
  expanded?: boolean;
}) {
  return (
    <>
      <MediaGallery urls={mediaUrls} className="story-media-bleed" />
      <div className="story-body">
        <h2 className="card-title">{title || "Untitled role"}</h2>
        <p className="meta">
          {[company, place, salary].filter(Boolean).join(" · ")}
        </p>
        {description && (
          <p className={`body-text ${expanded ? "" : "line-clamp-3"}`}>{description}</p>
        )}
      </div>
    </>
  );
}

export default function JobsPage() {
  const { token, user, locale } = useAuth();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [q, setQ] = useState("");
  const [composeOpen, setComposeOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [framedUrls, setFramedUrls] = useState<string[]>([]);
  const [uploadReset, setUploadReset] = useState(0);
  const [form, setForm] = useState({
    title: "",
    company: "",
    salary: "",
    description: "",
  });
  const isAdmin = canManageReporters(user);
  const canSubmit = Boolean(token && user);
  const placeLabel = user
    ? [user.location.village || user.location.mandal, user.location.district]
        .filter(Boolean)
        .join(", ")
    : "";

  async function load(search = q) {
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams();
      if (user?.location.district) query.set("district", user.location.district);
      if (search.trim()) query.set("q", search.trim());
      const qs = query.toString() ? `?${query}` : "";
      const data = await api.jobs(qs);
      setJobs(data.jobs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load jobs");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.location.district]);

  useEffect(() => {
    function onStatus(e: Event) {
      const job = (e as CustomEvent<Job>).detail;
      if (!job?.id) return;
      if (job.status === "approved") {
        setJobs((prev) => [job, ...prev.filter((j) => j.id !== job.id)]);
        setStatus(`Approved: ${job.title}`);
      } else if (job.status === "rejected") {
        setStatus(`Rejected: ${job.title}`);
      }
    }
    window.addEventListener("akasavani-job-status", onStatus);
    return () => window.removeEventListener("akasavani-job-status", onStatus);
  }, []);

  function closeCompose() {
    setComposeOpen(false);
    setError("");
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!token || !canSubmit) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const mediaUrls: string[] = [];
      for (let i = 0; i < framedUrls.length; i++) {
        const uploaded = await api.uploadImage(
          token,
          framedUrls[i],
          `job-${Date.now()}-${i}`,
        );
        mediaUrls.push(uploaded.url);
      }
      const res = await api.createJob(token, {
        title: form.title.trim(),
        company: form.company.trim(),
        salary: form.salary.trim() || undefined,
        description: form.description.trim(),
        ...(mediaUrls.length ? { mediaUrls, mediaUrl: mediaUrls[0] } : {}),
      });
      if (res.job.status === "approved") {
        setJobs((prev) => [res.job, ...prev.filter((j) => j.id !== res.job.id)]);
      }
      setForm({ title: "", company: "", salary: "", description: "" });
      setFramedUrls([]);
      setUploadReset((n) => n + 1);
      setStatus(
        res.message ||
          (isAdmin
            ? "Job published"
            : "Submitted — admin must approve before it shows in Jobs and Feed"),
      );
      setComposeOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post job");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-stack service-board">
      <PageHeader
        title={t(locale, "jobs")}
        subtitle="Approved local jobs in your district. New posts wait for admin review."
        actions={
          canSubmit ? (
            <Button
              type="button"
              size="sm"
              variant={composeOpen ? "outline" : "primary"}
              onClick={() => (composeOpen ? closeCompose() : setComposeOpen(true))}
            >
              {composeOpen ? "Close" : t(locale, "postJob")}
            </Button>
          ) : undefined
        }
      />

      {error && (
        <Banner tone="danger" size="sm" title={t(locale, "jobs")}>
          <div className="flex flex-wrap items-center gap-2">
            <span>{error}</span>
            <Button type="button" size="sm" variant="ghost" onClick={() => void load()}>
              {t(locale, "retry")}
            </Button>
          </div>
        </Banner>
      )}
      {status && <Toast tone="success">{status}</Toast>}

      <Panel className="service-board-toolbar">
        <SearchField
          value={q}
          onChange={setQ}
          onSearch={() => void load(q)}
          placeholder="Search roles or companies"
          buttonLabel={t(locale, "search")}
        />
        <p className="meta service-board-count !mt-2">
          {loading
            ? t(locale, "loading")
            : `${jobs.length} ${t(locale, "jobsOpen")}`}
          {user?.location.district ? ` · ${user.location.district}` : ""}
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
          {jobs.map((job) => {
            const open = expandedId === job.id;
            return (
              <Card key={job.id} className="service-board-card">
                <span className="service-board-chip">Hiring</span>
                <JobCardBody
                  title={job.title}
                  company={job.company}
                  salary={job.salary}
                  description={job.description}
                  place={job.location.district}
                  mediaUrls={jobMedia(job)}
                  expanded={open}
                />
                <div className="service-board-actions">
                  {job.description.length > 120 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setExpandedId(open ? null : job.id)}
                    >
                      {open ? t(locale, "showLess") : t(locale, "readMore")}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="tonal"
                    onClick={() =>
                      void shareListing(
                        job.title,
                        [job.company, job.salary, job.description].filter(Boolean).join(" · "),
                      ).then((msg) => msg && setStatus(msg))
                    }
                  >
                    {t(locale, "share")}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {!loading && !jobs.length && (
        <EmptyState
          title="No approved jobs yet"
          description="Approved local roles will show here. Post a job to submit for review."
          action={
            canSubmit ? (
              <Button type="button" size="sm" onClick={() => setComposeOpen(true)}>
                + Post a job
              </Button>
            ) : undefined
          }
        />
      )}

      {composeOpen && canSubmit && (
        <div className="compose-sheet" role="dialog" aria-modal="true">
          <button
            type="button"
            className="compose-backdrop"
            aria-label="Close"
            onClick={closeCompose}
          />
          <form className="compose-panel glass" onSubmit={onCreate}>
            <div className="panel-head">
              <h2 className="section-label">Post a job</h2>
              <button type="button" className="nav-back" onClick={closeCompose}>
                ✕
              </button>
            </div>
            <p className="meta !mt-0">
              {isAdmin
                ? "As admin, your job goes live immediately."
                : "Submitted jobs need admin approval before they appear in Jobs and Feed."}
            </p>
            <div className="field-grid cols-2 mt-3">
              <TextField
                size="sm"
                label="Role title"
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                required
                minLength={3}
              />
              <TextField
                size="sm"
                label="Company / office"
                value={form.company}
                onChange={(e) => setForm((p) => ({ ...p, company: e.target.value }))}
                required
                minLength={2}
              />
              <TextField
                size="sm"
                label="Salary (optional)"
                value={form.salary}
                onChange={(e) => setForm((p) => ({ ...p, salary: e.target.value }))}
                placeholder="₹18,000 – ₹25,000"
              />
            </div>
            <TextArea
              className="mt-3"
              label="Description"
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Duties, hours, who to contact"
              required
              minLength={10}
            />
            <ImageUploadField
              label="Job photos (optional)"
              maxImages={6}
              resetKey={uploadReset}
              onFramedUrlsChange={setFramedUrls}
              cardPreview={(urls) => (
                <JobCardBody
                  title={form.title}
                  company={form.company}
                  salary={form.salary}
                  description={form.description}
                  place={placeLabel}
                  mediaUrls={urls}
                  expanded
                />
              )}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? "Submitting…" : isAdmin ? "Publish job" : "Submit for approval"}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={closeCompose}>
                Cancel
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
