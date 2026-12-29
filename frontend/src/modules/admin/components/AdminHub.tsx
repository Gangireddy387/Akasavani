import { BottomNavIcon } from "@/shared/components/BottomNavIcon";
import { t, type DictKey } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { ADMIN_TABS } from "../adminTabs";
import type { AdminTab } from "../types";

type Item = { id: AdminTab; glyph: string };

const REVIEW: Item[] = [
  { id: "jobs", glyph: "jobs" },
  { id: "broadcasts", glyph: "radio" },
  { id: "civic", glyph: "civic" },
  { id: "classifieds", glyph: "classifieds" },
  { id: "chat", glyph: "messages" },
  { id: "reports", glyph: "flag" },
];

const LISTS: { titleKey: DictKey; items: Item[] }[] = [
  {
    titleKey: "people",
    items: [
      { id: "team", glyph: "profile" },
      { id: "members", glyph: "members" },
    ],
  },
  {
    titleKey: "adminGroupManage",
    items: [
      { id: "alerts", glyph: "alerts" },
      { id: "events", glyph: "events" },
      { id: "circles", glyph: "circles" },
      { id: "audit", glyph: "audit" },
      { id: "payouts", glyph: "payouts" },
      { id: "ads", glyph: "ads" },
      { id: "insights", glyph: "insights" },
    ],
  },
];

function labelOf(id: AdminTab, locale: Locale) {
  const tab = ADMIN_TABS.find((item) => item.id === id);
  return tab ? t(locale, tab.labelKey) : id;
}

type Props = {
  locale: Locale;
  loading: boolean;
  counts: Partial<Record<AdminTab, number>>;
  onOpen: (id: AdminTab) => void;
  isSuperAdmin: boolean;
};

function visibleTo(id: AdminTab, isSuperAdmin: boolean) {
  return isSuperAdmin || !ADMIN_TABS.find((tab) => tab.id === id)?.superAdminOnly;
}

/** Phone home screen for Admin. Tablet and desktop use the tab strip instead. */
export function AdminHub({ locale, loading, counts, onOpen, isSuperAdmin }: Props) {
  return (
    <nav className="admin-hub" aria-label={t(locale, "adminSections")}>
      <h2 className="admin-hub-title">{t(locale, "adminGroupReview")}</h2>
      <div className="admin-hub-tiles">
        {REVIEW.map(({ id, glyph }) => {
          const count = counts[id] ?? 0;
          return (
            <button
              key={id}
              type="button"
              className={`admin-hub-tile ${!loading && count > 0 ? "has-work" : ""}`}
              onClick={() => onOpen(id)}
            >
              <span className={`services-hub-icon is-${glyph}`} aria-hidden>
                <BottomNavIcon name={glyph} />
              </span>
              <strong>{loading ? "…" : count}</strong>
              <span className="admin-hub-label">{labelOf(id, locale)}</span>
            </button>
          );
        })}
      </div>

      {LISTS.map((group) => (
        <section key={group.titleKey}>
          <h2 className="admin-hub-title">{t(locale, group.titleKey)}</h2>
          <div className="services-hub-list">
            {group.items.filter(({ id }) => visibleTo(id, isSuperAdmin)).map(({ id, glyph }) => {
              const count = counts[id];
              return (
                <button
                  key={id}
                  type="button"
                  className="services-hub-row admin-hub-row"
                  onClick={() => onOpen(id)}
                >
                  <span className={`services-hub-icon is-${glyph}`} aria-hidden>
                    <BottomNavIcon name={glyph} />
                  </span>
                  <span className="admin-hub-label">{labelOf(id, locale)}</span>
                  {!loading && count ? <span className="admin-hub-count">{count}</span> : <span />}
                  <span className="services-hub-arrow" aria-hidden />
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </nav>
  );
}
