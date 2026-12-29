"use client";

import { BriefcaseBusiness, X } from "lucide-react";
import "@/styles/05-feed.css";
import "@/styles/07-chat.css";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type Job } from "@/shared/services/api-client";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { useServiceBoardShareDeepLink } from "@/shared/hooks/useServiceBoard";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t, tf } from "@/shared/i18n/translations";
import { canManageReporters } from "@/shared/utils/roles";
import { ServiceBoardPage } from "@/shared/components/ServiceBoardPage";
import { MissingDistrictPrompt } from "@/shared/components/MissingDistrictPrompt";
import { promptSignIn } from "@/shared/guest/signInPrompt";
import type { Locale } from "@/shared/types/models";
import {
  Button,
  Card,
  ImageUploadField,
  MediaGallery,
  LoadMoreBar,
  SearchField,
  ServiceBoardBody,
  TextArea,
  TextField,
} from "@/shared/components/ui";
import { LinkedText } from "@/shared/components/LinkedText";

function jobMedia(job: { mediaUrls?: string[]; mediaUrl?: string }) {
  return job.mediaUrls?.length
    ? job.mediaUrls
    : job.mediaUrl
      ? [job.mediaUrl]
      : [];
}

async function shareListing(
  job: {
    id: string;
    title: string;
    company: string;
    salary?: string;
    description: string;
    location: { district: string; mandal?: string };
  },
  locale: Locale,
) {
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
  if (result === "sheet") return "";
  if (result === "shared" || result === "whatsapp") return t(locale, "sharedOnWhatsApp");
  if (result === "copied") return t(locale, "copiedDistrictLink");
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
  locale,
}: {
  title: string;
  company: string;
  salary?: string;
  description: string;
  place?: string;
  mediaUrls?: string[];
  expanded?: boolean;
  locale: Locale;
}) {
  return (
    <>
      <MediaGallery urls={mediaUrls} className="story-media-bleed" />
      <div className="story-body">
        <h2 className="card-title">
          {title || t(locale, "untitledRole")}
        </h2>
        <p className="meta">
          {[company, place, salary].filter(Boolean).join(" · ")}
        </p>
        {description && (
          <LinkedText className={`body-text ${expanded ? "" : "line-clamp-3"}`} text={description} />
        )}
      </div>
    </>
  );
}

export default function JobsPage() {
  const { token, user, locale, place } = useAuth();
  const router = useRouter();
  const district = place?.district;
  const [jobs, setJobs] = useState<Job[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const nextCursorRef = useRef<string | null>(null);
  const [myJobs, setMyJobs] = useState<Job[]>([]);
  const [openAppsId, setOpenAppsId] = useState<string | null>(null);
  const [applications, setApplications] = useState<
    Array<{ id: string; userId: string; name: string; note: string }>
  >([]);
  const [q, setQ] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [composeOpen, setComposeOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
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

  const jobsQueryKey = district ? `jobs:${district}:${appliedQ}` : null;
  const {
    data: jobsData,
    error: jobsError,
    isLoading: jobsLoading,
    refetch: refetchJobs,
  } = useApiQuery(
    jobsQueryKey,
    async () => {
      const query = new URLSearchParams();
      query.set("district", district!);
      if (appliedQ.trim()) query.set("q", appliedQ.trim());
      return api.jobs(token, `?${query}`);
    },
    { enabled: Boolean(district) },
  );

  const loading = Boolean(district && jobsLoading);
  const error = jobsError?.message ?? actionError;

  useEffect(() => {
    setJobs(district ? jobsData?.jobs ?? [] : []);
    nextCursorRef.current = jobsData?.nextCursor || null;
    setHasMore(Boolean(jobsData?.hasMore && jobsData?.nextCursor));
  }, [district, jobsData]);

  async function loadMoreJobs() {
    const cursor = nextCursorRef.current;
    if (!district || !cursor || loadingMore) return;
    setLoadingMore(true);
    setActionError("");
    try {
      const query = new URLSearchParams();
      query.set("district", district);
      if (appliedQ.trim()) query.set("q", appliedQ.trim());
      query.set("cursor", cursor);
      const data = await api.jobs(token, `?${query}`);
      setJobs((prev) => {
        const seen = new Set(prev.map((j) => j.id));
        return [...prev, ...data.jobs.filter((j) => !seen.has(j.id))];
      });
      nextCursorRef.current = data.nextCursor || null;
      setHasMore(Boolean(data.hasMore && data.nextCursor));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t(locale, "couldNotLoadMoreJobs"));
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    if (!token) {
      setMyJobs([]);
      return;
    }
    void api
      .myJobs(token)
      .then((data) => setMyJobs(data.jobs))
      .catch(() => setMyJobs([]));
  }, [token, status]);

  const load = useCallback(
    (search = q) => {
      if (!district) {
        setJobs([]);
        return;
      }
      const next = search.trim();
      if (next === appliedQ) {
        void refetchJobs();
      } else {
        setAppliedQ(next);
      }
    },
    [district, q, appliedQ, refetchJobs],
  );

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [district]);

  useServiceBoardShareDeepLink(jobs, loading, {
    onOpenId: setExpandedId,
    setStatus,
    openedMessage: t(locale, "openedSharedJob"),
  });

  useEffect(() => {
    function onStatus(e: Event) {
      const job = (e as CustomEvent<Job>).detail;
      if (!job?.id) return;
      if (job.status === "approved") {
        setJobs((prev) => [job, ...prev.filter((j) => j.id !== job.id)]);
        setStatus(tf(locale, "approvedNamed", { title: job.title }));
      } else if (job.status === "rejected") {
        setStatus(tf(locale, "rejectedNamed", { title: job.title }));
      }
    }
    window.addEventListener("akasavani-job-status", onStatus);
    return () => window.removeEventListener("akasavani-job-status", onStatus);
  }, [locale]);

  function closeCompose() {
    setComposeOpen(false);
    setActionError("");
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!token || !canSubmit) return;
    setBusy(true);
    setActionError("");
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
            ? t(locale, "jobPublished")
            : t(locale, "jobSubmittedPending")),
      );
      setComposeOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t(locale, "couldNotPostJob"));
    } finally {
      setBusy(false);
    }
  }

  async function onApply(job: Job) {
    if (!token) {
      promptSignIn("apply");
      return;
    }
    setBusy(true);
    setActionError("");
    try {
      const res = await api.applyJob(token, job.id);
      setJobs((prev) =>
        prev.map((j) => (j.id === job.id ? { ...j, appliedByMe: true } : j)),
      );
      setStatus(res.message || t(locale, "applicationSent"));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t(locale, "couldNotApply"));
    } finally {
      setBusy(false);
    }
  }

  async function onContact(job: Job) {
    if (!token) {
      promptSignIn("contact");
      return;
    }
    if (!job.postedBy) return;
    setBusy(true);
    setActionError("");
    try {
      const res = await api.chatOpenDirect(
        token,
        job.postedBy,
        tf(locale, "chatAboutJob", { title: job.title, company: job.company }),
      );
      if (res.status === "open" && res.conversation?.id) {
        router.push(`/app/messages?c=${encodeURIComponent(res.conversation.id)}`);
        return;
      }
      setStatus(res.message || t(locale, "chatRequestSentPoster"));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t(locale, "couldNotContactPoster"));
    } finally {
      setBusy(false);
    }
  }

  async function onShowApplications(jobId: string) {
    if (!token) return;
    if (openAppsId === jobId) {
      setOpenAppsId(null);
      return;
    }
    try {
      const data = await api.jobApplications(token, jobId);
      setApplications(data.applications);
      setOpenAppsId(jobId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t(locale, "couldNotLoadApplications"));
    }
  }

  return (
    <ServiceBoardPage
      title={t(locale, "jobs")}
      subtitle={t(locale, "jobsSubtitle")}
      errorTitle={t(locale, "jobs")}
      error={error}
      status={status}
      onRetry={() => void load()}
      retryLabel={t(locale, "retry")}
      actions={
        canSubmit || !user ? (
          <Button
            type="button"
            size="sm"
            onClick={() => (canSubmit ? setComposeOpen(true) : promptSignIn("post"))}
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
              placeholder={t(locale, "searchJobs")}
            />
          </div>
          <p className="meta service-board-count">
            {loading
              ? t(locale, "loading")
              : `${jobs.length} ${t(locale, "jobsOpen")}`}
            {district ? ` · ${district}` : ""}
          </p>
        </div>
      }
    >
      {myJobs.length ? (
        <div className="card-grid" style={{ marginBottom: 16 }}>
          {myJobs.map((job) => (
            <Card key={job.id}>
              <p className="meta">
                {t(locale, "yourPost")} · {job.status || t(locale, "pending")}
                {typeof job.applicationCount === "number"
                  ? ` · ${job.applicationCount} ${
                      job.applicationCount === 1
                        ? t(locale, "applicationOne")
                        : t(locale, "applicationMany")
                    }`
                  : ""}
              </p>
              <h2 className="card-title">
                {job.title}
              </h2>
              <Button
                type="button"
                size="sm"
                variant="tonal"
                onClick={() => void onShowApplications(job.id)}
              >
                {openAppsId === job.id ? t(locale, "hideApplications") : t(locale, "viewApplications")}
              </Button>
              {openAppsId === job.id ? (
                <ul>
                  {applications.length ? (
                    applications.map((app) => (
                      <li key={app.id}>
                        {app.name}
                        {app.note ? ` — ${app.note}` : ""}
                      </li>
                    ))
                  ) : (
                    <li>{t(locale, "noApplicationsYet")}</li>
                  )}
                </ul>
              ) : null}
            </Card>
          ))}
        </div>
      ) : null}

      {user && !district ? (
        <MissingDistrictPrompt locale={locale} />
      ) : (
      <>
      <ServiceBoardBody
        emptyIcon={BriefcaseBusiness}
        loading={loading}
        isEmpty={!jobs.length}
        emptyTitle={t(locale, "noApprovedJobs")}
        emptyDescription={t(locale, "noApprovedJobsHint")}
        emptyAction={
          canSubmit ? (
            <Button type="button" size="sm" onClick={() => setComposeOpen(true)}>
              {t(locale, "postJob")}
            </Button>
          ) : undefined
        }
      >
        <div className="card-grid cols-3 service-board-grid">
          {jobs.map((job) => {
            const open = expandedId === job.id;
            return (
              <Card key={job.id} className="service-board-card" itemId={job.id}>
                <span className="service-board-chip">{t(locale, "hiring")}</span>
                <JobCardBody
                  title={job.title}
                  company={job.company}
                  salary={job.salary}
                  description={job.description}
                  place={job.location.district}
                  mediaUrls={jobMedia(job)}
                  expanded={open}
                  locale={locale}
                />
                {job.posterName ? (
                  <p className="meta">{tf(locale, "postedBy", { name: job.posterName })}</p>
                ) : null}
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
                      void shareListing(job, locale).then((msg) => msg && setStatus(msg))
                    }
                  >
                    {t(locale, "share")}
                  </Button>
                  {job.postedBy && job.postedBy !== user?.id ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy || job.appliedByMe}
                        onClick={() => void onApply(job)}
                      >
                        {job.appliedByMe ? t(locale, "applied") : t(locale, "apply")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="tonal"
                        disabled={busy}
                        onClick={() => void onContact(job)}
                      >
                        {t(locale, "contactPoster")}
                      </Button>
                    </>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      </ServiceBoardBody>
      {!loading && (
        <LoadMoreBar
          hasMore={hasMore}
          loading={loadingMore}
          onLoadMore={() => void loadMoreJobs()}
          locale={locale}
        />
      )}
      </>
      )}

      {composeOpen && canSubmit && (
        <div className="compose-sheet" role="dialog" aria-modal="true">
          <button
            type="button"
            className="compose-backdrop"
            aria-label={t(locale, "close")}
            onClick={closeCompose}
          />
          <form className="compose-panel glass" onSubmit={onCreate}>
            <div className="panel-head">
              <h2 className="section-label">{t(locale, "postJobTitle")}</h2>
              <button type="button" className="nav-back" aria-label={t(locale, "close")} onClick={closeCompose}>
                <X size={20} strokeWidth={2} aria-hidden />
              </button>
            </div>
            <p className="compose-lead meta">
              {isAdmin
                ? t(locale, "adminJobLiveNow")
                : t(locale, "jobNeedsApproval")}
            </p>
            <div className="compose-body">
              <div className="form-section">
                <p className="form-section-title">{t(locale, "basics")}</p>
                <div className="field-grid cols-2">
                  <TextField
                    size="sm"
                    label={t(locale, "roleTitle")}
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    required
                    minLength={3}
                  />
                  <TextField
                    size="sm"
                    label={t(locale, "companyOffice")}
                    value={form.company}
                    onChange={(e) => setForm((p) => ({ ...p, company: e.target.value }))}
                    required
                    minLength={2}
                  />
                  <TextField
                    className="span-2"
                    size="sm"
                    label={t(locale, "salaryOptional")}
                    value={form.salary}
                    onChange={(e) => setForm((p) => ({ ...p, salary: e.target.value }))}
                    placeholder={t(locale, "salaryExample")}
                  />
                  <TextArea
                    className="span-2"
                    size="sm"
                    label={t(locale, "description")}
                    value={form.description}
                    onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder={t(locale, "jobDutiesPlaceholder")}
                    required
                    minLength={10}
                    rows={3}
                  />
                </div>
              </div>
              <div className="form-section">
                <p className="form-section-title">{t(locale, "photosOptional")}</p>
                <ImageUploadField
                  label={t(locale, "jobPhotos")}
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
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? t(locale, "submitting") : isAdmin ? t(locale, "publishJob") : t(locale, "submitForApproval")}
              </Button>
            </div>
          </form>
        </div>
      )}
    </ServiceBoardPage>
  );
}
