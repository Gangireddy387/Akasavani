import { Button, Card, Chip, EmptyState, MediaGallery, Panel } from "@/shared/components/ui";
import { t, tf } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import type { PendingJob } from "../types";
import { LinkedText } from "@/shared/components/LinkedText";
import { LinkActions } from "@/shared/components/LinkActions";

type Props = {
  locale: Locale;
  pendingJobs: PendingJob[];
  selectedSet: Set<string>;
  bulkBusy: boolean;
  busyId: string | null;
  onToggleSelected: (id: string) => void;
  onReview: (id: string, next: "approved" | "rejected") => void;
  onRefresh: () => void;
};

export function AdminJobsTab({
  locale,
  pendingJobs,
  selectedSet,
  bulkBusy,
  busyId,
  onToggleSelected,
  onReview,
  onRefresh,
}: Props) {
  return (
    <Panel id="jobs" className="admin-section">
      <div className="panel-head">
        <h2 className="section-label">{t(locale, "jobsAwaiting")}</h2>
        <Button type="button" size="sm" variant="ghost" onClick={onRefresh}>
          {t(locale, "refresh")}
        </Button>
      </div>
      <p className="meta !mt-0">{t(locale, "jobsDeskLiveHint")}</p>
      {pendingJobs.length === 0 ? (
        <EmptyState className="mt-3" title={t(locale, "noPendingJobs")} description={t(locale, "noPendingJobsHint")} />
      ) : (
        <div className="card-grid cols-3 mt-3">
          {pendingJobs.map((job) => {
            const media =
              job.mediaUrls?.length ? job.mediaUrls : job.mediaUrl ? [job.mediaUrl] : [];
            const checked = selectedSet.has(job.id);
            return (
              <Card key={job.id} className={`admin-job-card${checked ? " is-selected" : ""}`}>
                <label className="admin-select-hit">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={bulkBusy}
                    onChange={() => onToggleSelected(job.id)}
                    aria-label={tf(locale, "selectJob", { title: job.title })}
                  />
                </label>
                <MediaGallery urls={media} className="story-media-bleed" />
                <div className="story-body flex flex-1 flex-col">
                  <div className="action-row min-w-0">
                    <h3 className="card-title !mb-0 min-w-0 flex-1">{job.title}</h3>
                    <Chip tone="tertiary">{t(locale, "pendingChip")}</Chip>
                  </div>
                  <p className="meta">
                    {job.company}
                    {job.salary ? ` · ${job.salary}` : ""} · {job.location.district}
                  </p>
                  <p className="meta !mt-0">{job.posterName || t(locale, "userFallback")}</p>
                  {job.posterPhone ? (
                    <LinkActions locale={locale} value={job.posterPhone} kind="phone" />
                  ) : null}
                  <LinkedText className="body-text line-clamp-3" text={job.description} />
                  <div className="admin-report-actions mt-auto pt-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={busyId === job.id || bulkBusy}
                      onClick={() => onReview(job.id, "approved")}
                    >
                      {busyId === job.id ? "…" : t(locale, "approve")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyId === job.id || bulkBusy}
                      onClick={() => onReview(job.id, "rejected")}
                    >
                      {t(locale, "reject")}
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </Panel>
  );
}