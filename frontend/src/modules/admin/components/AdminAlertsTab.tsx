import { Button, Card, Chip, EmptyState, Panel } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { LinkedText } from "@/shared/components/LinkedText";

export type AdminAlert = {
  id: string;
  title: string;
  body: string;
  kind: string;
  severity: string;
  hidden: boolean;
  reportCount?: number;
  authorName?: string;
  location: { district: string; mandal?: string; village?: string };
  createdAt: string;
};

type Props = {
  locale: Locale;
  alerts: AdminAlert[];
  busyId: string | null;
  onHidden: (id: string, hidden: boolean) => void;
  onDelete: (id: string) => void;
  onRefresh: () => void;
};

export function AdminAlertsTab({ locale, alerts, busyId, onHidden, onDelete, onRefresh }: Props) {
  return (
    <Panel id="alerts" className="admin-section">
      <div className="panel-head">
        <h2 className="section-label">{t(locale, "adminAlerts")}</h2>
        <Button type="button" size="sm" variant="ghost" onClick={onRefresh}>
          {t(locale, "refresh")}
        </Button>
      </div>
      <p className="meta !mt-0">{t(locale, "alertsDeskHint")}</p>
      {alerts.length === 0 ? (
        <EmptyState
          className="mt-3"
          title={t(locale, "noAdminAlerts")}
          description={t(locale, "noAdminAlertsHint")}
        />
      ) : (
        <div className="card-grid cols-3 mt-3">
          {alerts.map((alert) => (
            <Card key={alert.id}>
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone="neutral" className="capitalize">
                  {alert.kind}
                </Chip>
                <Chip
                  tone={
                    alert.severity === "urgent"
                      ? "error"
                      : alert.severity === "warning"
                        ? "tertiary"
                        : "neutral"
                  }
                  className="capitalize"
                >
                  {alert.severity}
                </Chip>
                {alert.hidden ? <Chip tone="error">{t(locale, "hidden")}</Chip> : null}
                {(alert.reportCount || 0) > 0 ? (
                  <Chip tone="error">
                    {alert.reportCount} {t(locale, "reportedCount")}
                  </Chip>
                ) : null}
              </div>
              <h3 className="card-title mt-2">{alert.title}</h3>
              <LinkedText className="body-text line-clamp-3" text={alert.body} />
              <p className="meta">
                {alert.authorName || t(locale, "desk")}
                {alert.location.district ? ` · ${alert.location.district}` : ""}
              </p>
              <div className="admin-card-actions mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busyId === alert.id}
                  onClick={() => onHidden(alert.id, !alert.hidden)}
                >
                  {alert.hidden ? t(locale, "unhide") : t(locale, "hideAlert")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  disabled={busyId === alert.id}
                  onClick={() => onDelete(alert.id)}
                >
                  {t(locale, "delete")}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </Panel>
  );
}
