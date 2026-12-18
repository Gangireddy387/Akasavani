import { Button, Card, Chip, EmptyState, MediaGallery, Panel } from "@/shared/components/ui";
import type { PendingJob } from "../types";

type Props = {
  pendingJobs: PendingJob[];
  selectedSet: Set<string>;
  bulkBusy: boolean;
  busyId: string | null;
  onToggleSelected: (id: string) => void;
  onReview: (id: string, next: "approved" | "rejected") => void;
  onRefresh: () => void;
};

export function AdminJobsTab({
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
        <h2 className="section-label">Jobs awaiting approval</h2>
        <Button type="button" size="sm" variant="ghost" onClick={onRefresh}>
          Refresh
        </Button>
      </div>
      <p className="meta !mt-0">
        Live via Socket.IO — new requests appear instantly. Approved jobs show in Jobs and Feed.
      </p>
      {pendingJobs.length === 0 ? (
        <EmptyState className="mt-3" title="No pending jobs" description="New citizen job posts will land here." />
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
                    aria-label={`Select job ${job.title}`}
                  />
                </label>
                <MediaGallery urls={media} className="story-media-bleed" />
                <div className="story-body flex flex-1 flex-col">
                  <div className="action-row min-w-0">
                    <h3 className="card-title !mb-0 min-w-0 flex-1">{job.title}</h3>
                    <Chip tone="tertiary">Pending</Chip>
                  </div>
                  <p className="meta">
                    {job.company}
                    {job.salary ? ` · ${job.salary}` : ""} · {job.location.district}
                  </p>
                  <p className="meta !mt-0">
                    {job.posterName || "User"}
                    {job.posterPhone ? ` · ${job.posterPhone}` : ""}
                  </p>
                  <p className="body-text line-clamp-3">{job.description}</p>
                  <div className="admin-report-actions mt-auto pt-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={busyId === job.id || bulkBusy}
                      onClick={() => onReview(job.id, "approved")}
                    >
                      {busyId === job.id ? "…" : "Approve"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyId === job.id || bulkBusy}
                      onClick={() => onReview(job.id, "rejected")}
                    >
                      Reject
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