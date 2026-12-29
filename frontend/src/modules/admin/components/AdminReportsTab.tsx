import { Badge, Button, Chip, EmptyState, MediaGallery, Panel } from "@/shared/components/ui";
import { t, tf } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { autoFlagReasons } from "@/shared/moderation/moderationError";
import { LinkedText } from "@/shared/components/LinkedText";
import type { ReportedPost } from "../types";

export type PendingAppeal = {
  id: string;
  postId: string;
  title: string;
  body: string;
  authorName: string;
};

type Props = {
  locale: Locale;
  reports: ReportedPost[];
  appeals?: PendingAppeal[];
  onRefresh: () => void;
  onHide: (postId: string, hidden: boolean) => void;
  onAskDelete: (postId: string, title: string) => void;
  onAppeal?: (id: string, action: "accept" | "reject") => void;
};

export function AdminReportsTab({
  locale,
  reports,
  appeals = [],
  onRefresh,
  onHide,
  onAskDelete,
  onAppeal,
}: Props) {
  return (
    <Panel id="reports" className="admin-section">
      <div className="panel-head">
        <h2 className="section-label">{t(locale, "adminReports")}</h2>
        <Button type="button" size="sm" variant="ghost" onClick={onRefresh}>
          {t(locale, "refresh")}
        </Button>
      </div>
      <p className="meta !mt-0">{t(locale, "reportsDeskHint")}</p>
      {appeals.length > 0 && (
        <div className="mt-3">
          <h3 className="section-label">{t(locale, "appeals")}</h3>
          {appeals.map((appeal) => (
            <div key={appeal.id} className="admin-report-row">
              <p className="admin-report-title">{appeal.title}</p>
              <p className="meta !mt-0">{appeal.authorName}</p>
              <LinkedText className="body-text" text={appeal.body} />
              {onAppeal && (
                <div className="admin-report-actions">
                  <Button type="button" size="sm" onClick={() => onAppeal(appeal.id, "accept")}>
                    {t(locale, "restorePost")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => onAppeal(appeal.id, "reject")}
                  >
                    {t(locale, "keepHidden")}
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {reports.length === 0 ? (
        <EmptyState
          className="mt-3"
          title={t(locale, "noReportsYet")}
          description={t(locale, "noReportsHint")}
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
                <Badge tone={r.hidden ? "neutral" : "tertiary"}>
                  {tf(locale, "reportsCount", { n: r.reportCount })}
                </Badge>
                {r.hidden && <Chip tone="neutral">{t(locale, "hidden")}</Chip>}
                {r.autoFlag && <Chip tone="error">{t(locale, "autoHeldSpam")}</Chip>}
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
              <LinkedText className="body-text !mt-1 line-clamp-2" text={r.body} />
              {r.autoFlag && (
                <p className="meta !mt-1">
                  {tf(locale, "autoHeldReasons", { reasons: autoFlagReasons(locale, r.autoFlag) })}
                </p>
              )}
              {r.latestReason && (
                <p className="meta !mt-1">{tf(locale, "latestReason", { reason: r.latestReason })}</p>
              )}
              <div className="admin-report-actions">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => onHide(r.postId, !r.hidden)}
                >
                  {r.hidden ? t(locale, "unhide") : t(locale, "hideFromFeed")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => onAskDelete(r.postId, r.title)}
                >
                  {t(locale, "delete")}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}