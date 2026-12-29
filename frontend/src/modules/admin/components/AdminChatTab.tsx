import { Button, Card, Chip, EmptyState, Panel } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { LinkedText } from "@/shared/components/LinkedText";

export type AdminChatReport = {
  id: string;
  reason: string;
  messageId: string;
  conversationId: string;
  body: string;
  deleted: boolean;
  reporterName?: string;
  senderName?: string;
  createdAt: string;
};

type Props = {
  locale: Locale;
  reports: AdminChatReport[];
  busyId: string | null;
  onHide: (id: string) => void;
  onRefresh: () => void;
};

export function AdminChatTab({ locale, reports, busyId, onHide, onRefresh }: Props) {
  return (
    <Panel id="chat" className="admin-section">
      <div className="panel-head">
        <h2 className="section-label">{t(locale, "adminChat")}</h2>
        <Button type="button" size="sm" variant="ghost" onClick={onRefresh}>
          {t(locale, "refresh")}
        </Button>
      </div>
      <p className="meta !mt-0">{t(locale, "chatDeskHint")}</p>
      {reports.length === 0 ? (
        <EmptyState
          className="mt-3"
          title={t(locale, "noChatReports")}
          description={t(locale, "noChatReportsHint")}
        />
      ) : (
        <div className="card-grid cols-3 mt-3">
          {reports.map((report) => (
            <Card key={report.id}>
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone="primary">{report.reason || t(locale, "spamScam")}</Chip>
                {report.deleted ? <Chip tone="error">{t(locale, "hidden")}</Chip> : null}
              </div>
              {report.deleted || !report.body ? (
                <p className="body-text mt-2 line-clamp-4">
                  {report.deleted ? t(locale, "messageDeleted") : t(locale, "attachment")}
                </p>
              ) : (
                <LinkedText className="body-text mt-2 line-clamp-4" text={report.body} />
              )}
              <p className="meta">
                {report.senderName || t(locale, "memberFallback")} · {t(locale, "report")}{" "}
                {report.reporterName || ""}
              </p>
              {!report.deleted && (
                <div className="mt-3">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busyId === report.id}
                    onClick={() => onHide(report.id)}
                  >
                    {t(locale, "hideMessage")}
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </Panel>
  );
}
