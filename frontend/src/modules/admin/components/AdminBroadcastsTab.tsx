import { Button, Chip, EmptyState, Panel } from "@/shared/components/ui";
import type { LiveSession } from "../types";

type Props = {
  pendingBroadcasts: LiveSession[];
  selectedSet: Set<string>;
  bulkBusy: boolean;
  busyId: string | null;
  onToggleSelected: (id: string) => void;
  onReview: (id: string, next: "approved" | "rejected") => void;
  onRefresh: () => void;
};

export function AdminBroadcastsTab({
  pendingBroadcasts,
  selectedSet,
  bulkBusy,
  busyId,
  onToggleSelected,
  onReview,
  onRefresh,
}: Props) {
  return (
    <Panel id="broadcasts" className="admin-section">
      <div className="panel-head">
        <h2 className="section-label">Live &amp; press meet requests</h2>
        <Button type="button" size="sm" variant="ghost" onClick={onRefresh}>
          Refresh
        </Button>
      </div>
      <p className="meta !mt-0">
        Politicians must schedule at least 5 minutes ahead. Approve before they can go live.
      </p>
      {pendingBroadcasts.length === 0 ? (
        <EmptyState
          className="mt-3"
          title="No pending broadcasts"
          description="New live / press meet requests will land here."
        />
      ) : (
        <div className="admin-report-list mt-3">
          {pendingBroadcasts.map((s) => {
            const checked = selectedSet.has(s.id);
            return (
              <div key={s.id} className={`admin-report-row${checked ? " is-selected" : ""}`}>
                <label className="admin-select-hit admin-select-hit--row">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={bulkBusy}
                    onChange={() => onToggleSelected(s.id)}
                    aria-label={`Select broadcast ${s.title}`}
                  />
                </label>
                <div className="action-row min-w-0">
                  <p className="admin-report-title">{s.title}</p>
                  <Chip tone={s.kind === "press_meet" ? "primary" : "tertiary"}>
                    {s.kind === "press_meet" ? "Press meet" : "Live"}
                  </Chip>
                  <Chip tone="tertiary">Pending</Chip>
                </div>
                <p className="meta !mt-0">
                  {s.hostName || "Host"}
                  {s.hostPhone ? ` · ${s.hostPhone}` : ""} · {s.location.district} ·{" "}
                  {new Date(s.scheduledAt).toLocaleString(undefined, {
                    day: "2-digit",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
                {s.description && <p className="body-text !mt-1 line-clamp-2">{s.description}</p>}
                <div className="admin-report-actions">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    disabled={busyId === s.id || bulkBusy}
                    onClick={() => onReview(s.id, "approved")}
                  >
                    {busyId === s.id ? "…" : "Approve"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busyId === s.id || bulkBusy}
                    onClick={() => onReview(s.id, "rejected")}
                  >
                    Reject
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}