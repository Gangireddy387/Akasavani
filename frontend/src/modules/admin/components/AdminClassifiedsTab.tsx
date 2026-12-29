import { Button, Card, Chip, EmptyState, Panel } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { LinkedText } from "@/shared/components/LinkedText";

export type PendingClassified = {
  id: string;
  title: string;
  price?: string;
  category: string;
  description: string;
  status: string;
  posterName?: string;
  location: { district: string; mandal?: string; village?: string };
};

export type ClassifiedFlag = {
  id: string;
  reason: string;
  listingId: string;
  title: string;
  status: string;
  reporterName?: string;
  posterName?: string;
};

type Props = {
  locale: Locale;
  pending: PendingClassified[];
  flags: ClassifiedFlag[];
  busyId: string | null;
  onReview: (id: string, next: "approved" | "rejected") => void;
  onRefresh: () => void;
};

export function AdminClassifiedsTab({ locale, pending, flags, busyId, onReview, onRefresh }: Props) {
  return (
    <div className="page-stack">
      <Panel id="classifieds" className="admin-section">
        <div className="panel-head">
          <h2 className="section-label">{t(locale, "adminClassifieds")}</h2>
          <Button type="button" size="sm" variant="ghost" onClick={onRefresh}>
            {t(locale, "refresh")}
          </Button>
        </div>
        <p className="meta !mt-0">{t(locale, "classifiedsPendingHint")}</p>
        {pending.length === 0 ? (
          <EmptyState
            className="mt-3"
            title={t(locale, "noPendingListings")}
            description={t(locale, "noPendingListingsHint")}
          />
        ) : (
          <div className="card-grid cols-3 mt-3">
            {pending.map((item) => (
              <Card key={item.id}>
                <Chip tone="primary" className="uppercase">
                  {item.category}
                </Chip>
                <h3 className="card-title mt-2">{item.title}</h3>
                {item.price && <p className="meta">₹ {item.price}</p>}
                <LinkedText className="body-text line-clamp-3" text={item.description} />
                <p className="meta">
                  {item.posterName || t(locale, "seller")}
                  {item.location?.district ? ` · ${item.location.district}` : ""}
                </p>
                <div className="flex flex-wrap gap-2 mt-3">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyId === item.id}
                    onClick={() => onReview(item.id, "approved")}
                  >
                    {t(locale, "approve")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busyId === item.id}
                    onClick={() => onReview(item.id, "rejected")}
                  >
                    {t(locale, "reject")}
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </Panel>

      <Panel className="admin-section">
        <div className="panel-head">
          <h2 className="section-label">{t(locale, "reportedListings")}</h2>
        </div>
        {flags.length === 0 ? (
          <EmptyState
            className="mt-3"
            title={t(locale, "noListingReports")}
            description={t(locale, "flaggedClassifiedsHint")}
          />
        ) : (
          <div className="card-grid cols-3 mt-3">
            {flags.map((flag) => (
              <Card key={flag.id}>
                <h3 className="card-title">{flag.title}</h3>
                <p className="body-text">{flag.reason}</p>
                <p className="meta">
                  {flag.reporterName || t(locale, "resident")} · {flag.status}
                </p>
                {flag.status !== "rejected" && (
                  <div className="mt-3">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyId === flag.listingId}
                      onClick={() => onReview(flag.listingId, "rejected")}
                    >
                      {t(locale, "takeDown")}
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
