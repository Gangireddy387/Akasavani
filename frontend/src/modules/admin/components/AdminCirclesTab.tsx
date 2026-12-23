import { Button, Card, Chip, EmptyState, Panel } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";

export type AdminCircle = {
  id: string;
  name: string;
  description: string;
  category: string;
  memberCount: number;
  verified: boolean;
  hidden: boolean;
  region: string;
  ownerName?: string;
  isSample?: boolean;
};

type Props = {
  locale: Locale;
  circles: AdminCircle[];
  busyId: string | null;
  onPatch: (id: string, next: { verified?: boolean; hidden?: boolean }) => void;
  onRefresh: () => void;
};

export function AdminCirclesTab({ locale, circles, busyId, onPatch, onRefresh }: Props) {
  return (
    <Panel id="circles" className="admin-section">
      <div className="panel-head">
        <h2 className="section-label">{t(locale, "adminCircles")}</h2>
        <Button type="button" size="sm" variant="ghost" onClick={onRefresh}>
          {t(locale, "refresh")}
        </Button>
      </div>
      <p className="meta !mt-0">{t(locale, "circlesDeskHint")}</p>
      {circles.length === 0 ? (
        <EmptyState
          className="mt-3"
          title={t(locale, "noAdminCircles")}
          description={t(locale, "noAdminCirclesHint")}
        />
      ) : (
        <div className="card-grid cols-3 mt-3">
          {circles.map((circle) => (
            <Card key={circle.id}>
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone="primary" className="uppercase">
                  {circle.category}
                </Chip>
                {circle.verified ? <Chip tone="success">{t(locale, "officialCircle")}</Chip> : null}
                {circle.hidden ? <Chip tone="error">{t(locale, "hidden")}</Chip> : null}
                {circle.isSample ? <Chip>{t(locale, "sample")}</Chip> : null}
              </div>
              <h3 className="card-title mt-2">{circle.name}</h3>
              <p className="body-text line-clamp-3">{circle.description}</p>
              <p className="meta">
                {circle.ownerName || t(locale, "noOwner")} · {circle.memberCount} {t(locale, "members")}
                {circle.region ? ` · ${circle.region}` : ""}
              </p>
              <div className="admin-card-actions mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busyId === circle.id}
                  onClick={() => onPatch(circle.id, { verified: !circle.verified })}
                >
                  {circle.verified ? t(locale, "unmarkOfficial") : t(locale, "markOfficial")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busyId === circle.id}
                  onClick={() => onPatch(circle.id, { hidden: !circle.hidden })}
                >
                  {circle.hidden ? t(locale, "unhide") : t(locale, "hideCircle")}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </Panel>
  );
}
