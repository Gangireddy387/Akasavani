import { Button, Card, Chip, EmptyState, MediaGallery, Panel, Select } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";
import type { CivicReport } from "@/shared/types/models";
import type { Locale } from "@/shared/types/models";
import { LinkedText } from "@/shared/components/LinkedText";

type Props = {
  locale: Locale;
  reports: CivicReport[];
  busyId: string | null;
  onStatus: (id: string, status: string) => void;
  onRefresh: () => void;
};

export function AdminCivicTab({ locale, reports, busyId, onStatus, onRefresh }: Props) {
  const statusOptions = [
    { value: "open", label: t(locale, "open") },
    { value: "in_progress", label: t(locale, "inProgress") },
    { value: "resolved", label: t(locale, "resolved") },
    { value: "closed", label: t(locale, "closed") },
  ];
  return (
    <Panel id="civic" className="admin-section">
      <div className="panel-head">
        <h2 className="section-label">{t(locale, "adminCivic")}</h2>
        <Button type="button" size="sm" variant="ghost" onClick={onRefresh}>
          {t(locale, "refresh")}
        </Button>
      </div>
      <p className="meta !mt-0">{t(locale, "civicDeskMoveHint")}</p>
      {reports.length === 0 ? (
        <EmptyState
          className="mt-3"
          title={t(locale, "noCivicReports")}
          description={t(locale, "noCivicReportsHint")}
        />
      ) : (
        <div className="card-grid cols-3 mt-3">
          {reports.map((report) => {
            const media = report.mediaUrls?.length
              ? report.mediaUrls
              : report.mediaUrl
                ? [report.mediaUrl]
                : [];
            return (
              <Card key={report.id}>
                <MediaGallery urls={media} className="story-media-bleed" />
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  <Chip tone="primary" className="uppercase">
                    {report.category}
                  </Chip>
                  <Chip className="uppercase">
                    {statusOptions.find((o) => o.value === report.status)?.label ||
                      report.status.replace("_", " ")}
                  </Chip>
                </div>
                <h3 className="card-title mt-2">{report.title}</h3>
                <LinkedText className="body-text line-clamp-3" text={report.description} />
                <p className="meta">
                  {report.reporterName || t(locale, "resident")}
                  {report.location?.district ? ` · ${report.location.district}` : ""}
                </p>
                <div className="mt-3 max-w-xs">
                  <Select
                    size="sm"
                    label={t(locale, "status")}
                    disabled={busyId === report.id}
                    value={
                      statusOptions.some((o) => o.value === report.status)
                        ? report.status
                        : "open"
                    }
                    onChange={(e) => onStatus(report.id, e.target.value)}
                    options={statusOptions}
                  />
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
