import { Badge, Button, Chip, EmptyState, MediaGallery, Panel } from "@/shared/components/ui";
import type { ReportedPost } from "../types";

type Props = {
  reports: ReportedPost[];
  onRefresh: () => void;
  onHide: (postId: string, hidden: boolean) => void;
  onAskDelete: (postId: string, title: string) => void;
};

export function AdminReportsTab({ reports, onRefresh, onHide, onAskDelete }: Props) {
  return (
    <Panel id="reports" className="admin-section">
      <div className="panel-head">
        <h2 className="section-label">Reported posts</h2>
        <Button type="button" size="sm" variant="ghost" onClick={onRefresh}>
          Refresh
        </Button>
      </div>
      <p className="meta !mt-0">Hide removes a post from the public feed. Delete removes it for good.</p>

      {reports.length === 0 ? (
        <EmptyState
          className="mt-3"
          title="No reports yet"
          description="When citizens report a post, it will show up here for review."
        />
      ) : (
        <div className="admin-report-list mt-3">
          {reports.map((r) => (
            <div key={r.postId} className="admin-report-row">
              {r.mediaUrl ? (
                <MediaGallery urls={[r.mediaUrl]} className="story-media-bleed mb-2" />
              ) : null}
              <div className="action-row min-w-0">
                <p className="admin-report-title">{r.title}</p>
                <Badge tone={r.hidden ? "neutral" : "tertiary"}>{r.reportCount} reports</Badge>
                {r.hidden && <Chip tone="neutral">Hidden</Chip>}
              </div>
              <p className="meta !mt-0">
                {r.authorName} · {r.authorPhone} · {r.district} ·{" "}
                {new Date(r.createdAt).toLocaleString(undefined, {
                  day: "2-digit",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
              <p className="body-text !mt-1 line-clamp-2">{r.body}</p>
              {r.latestReason && <p className="meta !mt-1">Latest reason: {r.latestReason}</p>}
              <div className="admin-report-actions">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => onHide(r.postId, !r.hidden)}
                >
                  {r.hidden ? "Unhide" : "Hide from feed"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => onAskDelete(r.postId, r.title)}
                >
                  Delete
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}