import { Button, Chip, EmptyState, Panel } from "@/shared/components/ui";
import { t, tf } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import type { LiveSession } from "../types";

type Props = {
  locale: Locale;
  pendingBroadcasts: LiveSession[];
  selectedSet: Set<string>;
  bulkBusy: boolean;
  busyId: string | null;
  onToggleSelected: (id: string) => void;
  onReview: (id: string, next: "approved" | "rejected") => void;
  onRefresh: () => void;
};

export function AdminBroadcastsTab({
  locale,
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
        <h2 className="section-label">{t(locale, "livePressRequests")}</h2>
        <Button type="button" size="sm" variant="ghost" onClick={onRefresh}>
          {t(locale, "refresh")}
        </Button>
      </div>
      <p className="meta !mt-0">{t(locale, "livePressDeskHint")}</p>
      {pendingBroadcasts.length === 0 ? (
        <EmptyState
          className="mt-3"
          title={t(locale, "noPendingBroadcasts")}
          description={t(locale, "newBroadcastsLand")}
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
                    aria-label={tf(locale, "selectBroadcast", { title: s.title })}
                  />
                </label>
                <div className="action-row min-w-0">
                  <p className="admin-report-title">{s.title}</p>
                  <Chip tone={s.kind === "press_meet" ? "primary" : "tertiary"}>
                    {s.kind === "press_meet" ? t(locale, "pressMeet") : t(locale, "live")}
                  </Chip>
                  <Chip tone="tertiary">{t(locale, "pendingChip")}</Chip>
                </div>
                <p className="meta !mt-0">
                  {s.hostName || t(locale, "host")}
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
                    {busyId === s.id ? "…" : t(locale, "approve")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busyId === s.id || bulkBusy}
                    onClick={() => onReview(s.id, "rejected")}
                  >
                    {t(locale, "reject")}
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