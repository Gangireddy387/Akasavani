import { Button, EmptyState, Panel } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";

export type AdminAuditEvent = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorName?: string;
  createdAt: string;
};

type Props = {
  locale: Locale;
  events: AdminAuditEvent[];
  onRefresh: () => void;
};

export function AdminAuditTab({ locale, events, onRefresh }: Props) {
  return (
    <Panel id="audit" className="admin-section">
      <div className="panel-head">
        <h2 className="section-label">{t(locale, "adminAudit")}</h2>
        <Button type="button" size="sm" variant="ghost" onClick={onRefresh}>
          {t(locale, "refresh")}
        </Button>
      </div>
      <p className="meta !mt-0">{t(locale, "auditDeskHint")}</p>
      {events.length === 0 ? (
        <EmptyState
          className="mt-3"
          title={t(locale, "noAuditEvents")}
          description={t(locale, "noAuditEventsHint")}
        />
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="admin-audit-table">
            <thead>
              <tr>
                <th>{t(locale, "when")}</th>
                <th>{t(locale, "actor")}</th>
                <th>{t(locale, "action")}</th>
                <th>{t(locale, "target")}</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id}>
                  <td data-label={t(locale, "when")}>{new Date(event.createdAt).toLocaleString()}</td>
                  <td data-label={t(locale, "actor")}>{event.actorName || t(locale, "system")}</td>
                  <td data-label={t(locale, "action")}>{event.action}</td>
                  <td data-label={t(locale, "target")}>
                    {event.entityType}
                    {event.entityId ? ` · ${event.entityId}` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
