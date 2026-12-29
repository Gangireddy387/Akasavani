import { Button, Card, Chip, EmptyState, Panel } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { LinkedText } from "@/shared/components/LinkedText";

export type AdminEvent = {
  id: string;
  title: string;
  description: string;
  venue: string;
  startsAt: string;
  hidden: boolean;
  reportCount?: number;
  goingCount?: number;
  organizerName?: string;
  location: { district: string; mandal?: string; village?: string };
};

type Props = {
  locale: Locale;
  events: AdminEvent[];
  busyId: string | null;
  onHidden: (id: string, hidden: boolean) => void;
  onDelete: (id: string) => void;
  onRefresh: () => void;
};

export function AdminEventsTab({ locale, events, busyId, onHidden, onDelete, onRefresh }: Props) {
  return (
    <Panel id="events" className="admin-section">
      <div className="panel-head">
        <h2 className="section-label">{t(locale, "adminEvents")}</h2>
        <Button type="button" size="sm" variant="ghost" onClick={onRefresh}>
          {t(locale, "refresh")}
        </Button>
      </div>
      <p className="meta !mt-0">{t(locale, "eventsDeskHint")}</p>
      {events.length === 0 ? (
        <EmptyState
          className="mt-3"
          title={t(locale, "noAdminEvents")}
          description={t(locale, "noAdminEventsHint")}
        />
      ) : (
        <div className="card-grid cols-3 mt-3">
          {events.map((event) => (
            <Card key={event.id}>
              <div className="flex flex-wrap items-center gap-2">
                {event.hidden ? <Chip tone="error">{t(locale, "hidden")}</Chip> : null}
                {(event.reportCount || 0) > 0 ? (
                  <Chip tone="error">
                    {event.reportCount} {t(locale, "reportedCount")}
                  </Chip>
                ) : null}
                <Chip tone="neutral">
                  {event.goingCount || 0} {t(locale, "going")}
                </Chip>
              </div>
              <h3 className="card-title mt-2">{event.title}</h3>
              <LinkedText className="body-text line-clamp-3" text={event.description} />
              <p className="meta">
                {event.organizerName || t(locale, "desk")}
                {event.venue ? ` · ${event.venue}` : ""}
                {event.location.district ? ` · ${event.location.district}` : ""}
              </p>
              <div className="admin-card-actions mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busyId === event.id}
                  onClick={() => onHidden(event.id, !event.hidden)}
                >
                  {event.hidden ? t(locale, "unhide") : t(locale, "hideEvent")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  disabled={busyId === event.id}
                  onClick={() => onDelete(event.id)}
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
