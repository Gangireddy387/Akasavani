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
  ImageUploadField,
  MediaGallery,
  PageHeader,
  SearchField,
  ServiceBoardBody,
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

async function shareListing(job: {
  id: string;
  title: string;
  company: string;
  salary?: string;
  description: string;
  location: { district: string; mandal?: string };
}) {
  const { shareAkasavaniItem } = await import("@/shared/utils/whatsappShare");
  const result = await shareAkasavaniItem({
    module: "job",
    id: job.id,
    title: job.title,
    detail: [job.company, job.salary, job.description].filter(Boolean).join(" · "),
    district: job.location.district,
    mandal: job.location.mandal,
    place: job.location.district,
  });
  if (result === "shared" || result === "whatsapp") return "Shared on WhatsApp";
  if (result === "copied") return "Copied district link";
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

  async function load(search = q) {
    const district = user?.location.district;
    if (!district) {
      setJobs([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams();
      query.set("district", district);
      if (search.trim()) query.set("q", search.trim());
      const data = await api.jobs(token, `?${query}`);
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
    if (loading || !jobs.length) return;
    const id = new URLSearchParams(window.location.search).get("id");
    if (!id) return;
    if (jobs.some((j) => j.id === id)) {
      setExpandedId(id);
      setStatus("Opened shared job");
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
  }, [loading, jobs]);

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
              onClick={() => setComposeOpen(true)}
            >
              {t(locale, "postJob")}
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
                onSearch={() => void load(q)}
                placeholder="Search roles or companies"
              />
            </div>
            <p className="meta service-board-count">
              {loading
                ? t(locale, "loading")
                : `${jobs.length} ${t(locale, "jobsOpen")}`}
              {user?.location.district ? ` · ${user.location.district}` : ""}
            </p>
          </div>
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

      <ServiceBoardBody
        loading={loading}
        isEmpty={!jobs.length}
        emptyTitle="No approved jobs yet"
        emptyDescription="Approved local roles will show here. Post a job to submit for review."
        emptyAction={
          canSubmit ? (
            <Button type="button" size="sm" onClick={() => setComposeOpen(true)}>
              + Post a job
            </Button>
          ) : undefined
        }
      >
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
                      void shareListing(job).then((msg) => msg && setStatus(msg))
                    }
                  >
                    {t(locale, "share")}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      </ServiceBoardBody>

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
              <button type="button" className="nav-back" aria-label="Close" onClick={closeCompose}>
                ✕
              </button>
            </div>
            <p className="compose-lead meta">
              {isAdmin
                ? "As admin, your job goes live immediately."
                : "Needs admin approval before it shows in Jobs and Feed."}
            </p>
            <div className="compose-body">
              <div className="form-section">
                <p className="form-section-title">Basics</p>
                <div className="field-grid cols-2">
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
                    className="span-2"
                    size="sm"
                    label="Salary (optional)"
                    value={form.salary}
                    onChange={(e) => setForm((p) => ({ ...p, salary: e.target.value }))}
                    placeholder="₹18,000 – ₹25,000"
                  />
                  <TextArea
                    className="span-2"
                    size="sm"
                    label="Description"
                    value={form.description}
                    onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Duties, hours, who to contact"
                    required
                    minLength={10}
                    rows={3}
                  />
                </div>
              </div>
              <div className="form-section">
                <p className="form-section-title">Photos (optional)</p>
                <ImageUploadField
                  label="Job photos"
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
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? "Submitting…" : isAdmin ? "Publish job" : "Submit for approval"}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
