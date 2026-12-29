"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Banner, Button, Panel, Skeleton } from "@/shared/components/ui";
import { t, tf, type DictKey } from "@/shared/i18n/translations";
import { api, type AnalyticsSummary } from "@/shared/services/api-client";
import type { Locale } from "@/shared/types/models";
import { formatPercent, formatRate } from "@/shared/utils/percent";

type Props = {
  locale: Locale;
  token: string;
};

type DailyRow = AnalyticsSummary["daily"][number];

const RANGES = [7, 30, 90] as const;

const FUNNEL_HINTS: Record<
  "insightsLanding" | "insightsGuestBrowse" | "insightsSignupStarted" | "insightsRegistered" | "insightsApproved",
  DictKey
> = {
  insightsLanding: "insightsLandingHint",
  insightsGuestBrowse: "insightsGuestBrowseHint",
  insightsSignupStarted: "insightsSignupStartedHint",
  insightsRegistered: "insightsRegisteredHint",
  insightsApproved: "insightsApprovedHint",
};

/** Continuation from the previous join step. Nested counts never exceed the row above. */
function continuedRate(current: number, previous: number) {
  if (previous <= 0) return null;
  return (Math.min(current, previous) / previous) * 100;
}

function waitLabel(locale: Locale, minutes: number | null) {
  if (minutes == null) return "—";
  if (minutes < 60) return tf(locale, "insightsMinutes", { n: Math.round(minutes) });
  return tf(locale, "insightsHours", { n: Math.round((minutes / 60) * 10) / 10 });
}

function eventLabel(name: string) {
  return name.replace(/_/g, " ").replace(/^\w/, (ch) => ch.toUpperCase());
}

function formatDay(day: string, locale: Locale) {
  const date = new Date(`${day}T00:00:00`);
  if (Number.isNaN(date.getTime())) return day;
  return date.toLocaleDateString(locale, { day: "numeric", month: "short" });
}

function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <div className="insights-stat">
      <span className="insights-stat-label">{label}</span>
      <strong className="insights-stat-value">{value}</strong>
      {hint ? <span className="insights-stat-hint">{hint}</span> : null}
    </div>
  );
}

function BarList({
  rows,
  empty,
  total,
}: {
  rows: { key: string; label: string; value: number }[];
  empty: string;
  total: number;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="meta">{empty}</p>;
  return (
    <ul className="insights-bars">
      {rows.map((row) => (
        <li key={row.key}>
          <span className="insights-bar-label" title={row.label}>
            {row.label}
          </span>
          <span className="insights-bar-track" aria-hidden>
            <span style={{ width: `${(row.value / max) * 100}%` }} />
          </span>
          <strong>{row.value}</strong>
          <em>{formatPercent(row.value, total)}</em>
        </li>
      ))}
    </ul>
  );
}

function openTeamDesk() {
  window.location.hash = "team";
}

/** Super-admin growth dashboard: active people, join funnel, retention. */
export function AdminInsightsTab({ locale, token }: Props) {
  const [days, setDays] = useState<number>(30);
  const [data, setData] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedDay, setSelectedDay] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const next = await api.analyticsSummary(token, days);
      setData(next);
      setSelectedDay((prev) =>
        next.daily.some((row) => row.day === prev) ? prev : next.daily[next.daily.length - 1]?.day || "",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoad"));
    } finally {
      setLoading(false);
    }
  }, [token, days, locale]);

  useEffect(() => {
    void load();
  }, [load]);

  const funnel = data?.funnel;
  const funnelSteps: { key: keyof typeof FUNNEL_HINTS; value: number }[] = funnel
    ? [
        { key: "insightsLanding", value: funnel.landing },
        { key: "insightsGuestBrowse", value: funnel.guestBrowse },
        { key: "insightsSignupStarted", value: funnel.signupStarted },
        { key: "insightsRegistered", value: funnel.registered },
        { key: "insightsApproved", value: funnel.approved },
      ]
    : [];
  const maxFunnel = Math.max(1, ...funnelSteps.map((step) => step.value));
  const maxDaily = Math.max(1, ...(data?.daily || []).map((d) => d.visitors));
  const accountsRegistered = funnel?.accountsRegistered ?? funnel?.registered ?? 0;
  const accountsApproved = funnel?.accountsApproved ?? funnel?.approved ?? 0;
  const visitorTotal = data?.visitors ?? 0;
  const eventTotal = data?.events ?? 0;
  const districtVisitorTotal = data?.districtVisitors ?? visitorTotal;
  const period = useMemo(() => {
    const rows = data?.daily || [];
    return rows.reduce(
      (acc, row) => ({
        signups: acc.signups + row.signups,
        posts: acc.posts + row.posts,
        peakVisitors: Math.max(acc.peakVisitors, row.visitors),
      }),
      { signups: 0, posts: 0, peakVisitors: 0 },
    );
  }, [data]);
  const selected = data?.daily.find((row) => row.day === selectedDay) ?? data?.daily[data.daily.length - 1];
  const pendingNow = funnel?.pendingNow ?? 0;

  return (
    <Panel id="insights" className="admin-section insights">
      <div className="panel-head insights-head">
        <h2 className="section-label">{t(locale, "adminInsights")}</h2>
        <div className="insights-range" role="group" aria-label={t(locale, "insightsRange")}>
          {RANGES.map((n) => (
            <button
              key={n}
              type="button"
              className={`service-filter-chip ${days === n ? "is-active" : ""}`}
              onClick={() => setDays(n)}
            >
              {tf(locale, "insightsDays", { n })}
            </button>
          ))}
          <Button type="button" size="sm" variant="ghost" onClick={() => void load()}>
            {t(locale, "refresh")}
          </Button>
        </div>
      </div>
      <p className="meta admin-desk-hint">{t(locale, "insightsHint")}</p>

      {error ? <Banner tone="danger" size="sm" title={error} /> : null}

      {loading && !data ? (
        <div className="mt-3 space-y-3" aria-busy>
          <Skeleton className="h-16 w-full" />
          <Skeleton lines={4} />
        </div>
      ) : data ? (
        <div className={`insights-body ${loading ? "is-refreshing" : ""}`}>
          <section className="insights-actions" aria-label={t(locale, "insightsNow")}>
            <article className={`insights-action ${pendingNow > 0 ? "is-alert" : ""}`}>
              <span className="insights-stat-label">{t(locale, "insightsPendingNow")}</span>
              <strong className="insights-stat-value">{pendingNow}</strong>
              <span className="insights-stat-hint">{t(locale, "insightsPendingHint")}</span>
              <Button type="button" size="sm" onClick={openTeamDesk}>
                {t(locale, "insightsReviewPeople")}
              </Button>
            </article>
            <Stat
              label={tf(locale, "insightsPeriodSignups", { n: days })}
              value={period.signups}
              hint={t(locale, "insightsPeriodSignupsHint")}
            />
            <Stat
              label={tf(locale, "insightsPeriodPosts", { n: days })}
              value={period.posts}
              hint={t(locale, "insightsPeriodPostsHint")}
            />
            <Stat
              label={t(locale, "insightsPeakDay")}
              value={period.peakVisitors}
              hint={t(locale, "insightsPeakDayHint")}
            />
          </section>

          <section className="insights-section">
            <h3 className="insights-heading">{t(locale, "insightsShares")}</h3>
            <p className="meta insights-section-hint">{t(locale, "insightsSharesHint")}</p>
            <div className="insights-stats">
              <Stat
                label={t(locale, "insightsShareClicks")}
                value={data.shares?.clicks ?? 0}
                hint={tf(locale, "insightsShareClicksHint", { n: data.shares?.clickPeople ?? 0 })}
              />
              <Stat
                label={t(locale, "insightsShareVisits")}
                value={data.shares?.visits ?? 0}
                hint={tf(locale, "insightsShareVisitsHint", { n: data.shares?.visitPeople ?? 0 })}
              />
            </div>
          </section>

          <section className="insights-section">
            <h3 className="insights-heading">{t(locale, "insightsActive")}</h3>
            <p className="meta insights-section-hint">{t(locale, "insightsActiveHint")}</p>
            <div className="insights-stats">
              <Stat
                label={t(locale, "insightsDau")}
                value={data.active.dau}
                hint={`${tf(locale, "insightsMembersN", { n: data.active.dauMembers })} · ${tf(locale, "insightsGuestsN", { n: Math.max(0, data.active.dau - data.active.dauMembers) })}`}
              />
              <Stat
                label={t(locale, "insightsWau")}
                value={data.active.wau}
                hint={`${tf(locale, "insightsMembersN", { n: data.active.wauMembers })} · ${tf(locale, "insightsGuestsN", { n: Math.max(0, data.active.wau - data.active.wauMembers) })}`}
              />
              <Stat
                label={t(locale, "insightsMau")}
                value={data.active.mau}
                hint={`${tf(locale, "insightsMembersN", { n: data.active.mauMembers })} · ${tf(locale, "insightsGuestsN", { n: Math.max(0, data.active.mau - data.active.mauMembers) })}`}
              />
              <Stat
                label={t(locale, "insightsStickiness")}
                value={formatPercent(data.active.dau, data.active.mau)}
                hint={t(locale, "insightsStickinessHint")}
              />
            </div>
          </section>

          <section className="insights-section">
            <h3 className="insights-heading">{t(locale, "insightsFunnel")}</h3>
            <p className="meta insights-funnel-hint">{t(locale, "insightsFunnelHint")}</p>
            <div className="insights-funnel-head" aria-hidden>
              <span>{t(locale, "insightsFunnelStep")}</span>
              <span />
              <span>{t(locale, "insightsFunnelPeople")}</span>
              <span>{t(locale, "insightsFunnelContinued")}</span>
            </div>
            <ol className="insights-funnel">
              {funnelSteps.map((step, i) => {
                const previous = i === 0 ? 0 : funnelSteps[i - 1].value;
                const continued = i === 0 ? null : continuedRate(step.value, previous);
                const continuedText =
                  i === 0
                    ? t(locale, "insightsFunnelStart")
                    : continued == null
                      ? "—"
                      : formatRate(continued);
                const continuedTitle =
                  i === 0
                    ? t(locale, "insightsFunnelStartHint")
                    : continued == null
                      ? t(locale, "insightsFunnelGapHint")
                      : tf(locale, "insightsFunnelContinuedHint", { n: formatRate(continued).replace("%", "") });
                return (
                  <li key={step.key}>
                    <span className="insights-funnel-step">
                      <strong>{t(locale, step.key)}</strong>
                      <span className="meta">{t(locale, FUNNEL_HINTS[step.key])}</span>
                    </span>
                    <span className="insights-bar-track" aria-hidden>
                      <span style={{ width: `${Math.max(4, (step.value / maxFunnel) * 100)}%` }} />
                    </span>
                    <strong>{step.value}</strong>
                    <em title={continuedTitle} aria-label={continuedTitle}>
                      {continuedText}
                    </em>
                  </li>
                );
              })}
            </ol>
            <div className="insights-stats">
              <Stat
                label={t(locale, "insightsAvgApproval")}
                value={waitLabel(locale, funnel?.avgApprovalMinutes ?? null)}
                hint={t(locale, "insightsAvgApprovalHint")}
              />
              <Stat
                label={t(locale, "insightsApproved")}
                value={formatPercent(accountsApproved, accountsRegistered)}
                hint={tf(locale, "insightsApprovedOf", {
                  approved: accountsApproved,
                  n: accountsRegistered,
                })}
              />
            </div>
          </section>

          <section className="insights-section">
            <h3 className="insights-heading">{t(locale, "insightsRetention")}</h3>
            <p className="meta insights-section-hint">{t(locale, "insightsRetentionHint")}</p>
            <div className="insights-stats">
              {(["d1", "d7", "d30"] as const).map((key) => {
                const point = data.retention[key];
                return (
                  <Stat
                    key={key}
                    label={t(locale, key === "d1" ? "insightsD1" : key === "d7" ? "insightsD7" : "insightsD30")}
                    value={formatPercent(point.returned ?? 0, point.eligible)}
                    hint={tf(locale, "insightsReturnedOf", {
                      returned: point.returned ?? 0,
                      eligible: point.eligible,
                    })}
                  />
                );
              })}
            </div>
          </section>

          <section className="insights-section">
            <h3 className="insights-heading">{t(locale, "insightsDaily")}</h3>
            <p className="meta insights-section-hint">{t(locale, "insightsDailyHint")}</p>
            <div className="insights-daily" role="list" aria-label={t(locale, "insightsDaily")}>
              {data.daily.map((d) => (
                <button
                  key={d.day}
                  type="button"
                  role="listitem"
                  className={`insights-daily-bar ${selected?.day === d.day ? "is-selected" : ""}`}
                  style={{ height: `${Math.max(8, (d.visitors / maxDaily) * 100)}%` }}
                  title={tf(locale, "insightsDayTip", {
                    day: d.day,
                    visitors: d.visitors,
                    members: d.members,
                    signups: d.signups,
                    posts: d.posts,
                  })}
                  aria-pressed={selected?.day === d.day}
                  aria-label={tf(locale, "insightsDayTip", {
                    day: d.day,
                    visitors: d.visitors,
                    members: d.members,
                    signups: d.signups,
                    posts: d.posts,
                  })}
                  onClick={() => setSelectedDay(d.day)}
                />
              ))}
            </div>
            {data.daily.length > 0 ? (
              <div className="insights-daily-scale">
                <span>{formatDay(data.daily[0].day, locale)}</span>
                <span>{formatDay(data.daily[data.daily.length - 1].day, locale)}</span>
              </div>
            ) : null}
            {selected ? <DayDetail locale={locale} day={selected} /> : null}
            <div className="insights-table-wrap">
              <table className="admin-audit-table insights-table">
                <thead>
                  <tr>
                    <th>{t(locale, "insightsDay")}</th>
                    <th>{t(locale, "insightsVisitors")}</th>
                    <th>{t(locale, "insightsMembers")}</th>
                    <th>{t(locale, "insightsSignups")}</th>
                    <th>{t(locale, "insightsPosts")}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...data.daily].reverse().map((d) => (
                    <tr
                      key={d.day}
                      className={selected?.day === d.day ? "is-selected" : ""}
                      onClick={() => setSelectedDay(d.day)}
                    >
                      <td data-label={t(locale, "insightsDay")}>{d.day}</td>
                      <td data-label={t(locale, "insightsVisitors")}>{d.visitors}</td>
                      <td data-label={t(locale, "insightsMembers")}>{d.members}</td>
                      <td data-label={t(locale, "insightsSignups")}>{d.signups}</td>
                      <td data-label={t(locale, "insightsPosts")}>{d.posts}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="insights-split">
            <section className="insights-section">
              <h3 className="insights-heading">{t(locale, "insightsPlatforms")}</h3>
              <p className="meta insights-section-hint">{t(locale, "insightsPlatformsHint")}</p>
              <BarList
                empty={t(locale, "insightsNoData")}
                total={visitorTotal}
                rows={data.platforms.map((p) => ({
                  key: p.platform,
                  label: p.platform.replace(/^\w/, (ch) => ch.toUpperCase()),
                  value: p.visitors,
                }))}
              />
            </section>
            <section className="insights-section">
              <h3 className="insights-heading">{t(locale, "insightsDistricts")}</h3>
              <p className="meta insights-section-hint">{t(locale, "insightsDistrictsHint")}</p>
              <BarList
                empty={t(locale, "insightsNoData")}
                total={districtVisitorTotal}
                rows={data.districts.map((d) => ({
                  key: d.district,
                  label: d.district,
                  value: d.visitors,
                }))}
              />
            </section>
            <section className="insights-section">
              <h3 className="insights-heading">{t(locale, "insightsTopEvents")}</h3>
              <p className="meta insights-section-hint">{t(locale, "insightsTopEventsHint")}</p>
              <BarList
                empty={t(locale, "insightsNoData")}
                total={eventTotal}
                rows={data.topEvents.map((e) => ({ key: e.name, label: eventLabel(e.name), value: e.count }))}
              />
            </section>
          </div>
        </div>
      ) : null}
    </Panel>
  );
}

function DayDetail({ locale, day }: { locale: Locale; day: DailyRow }) {
  return (
    <div className="insights-day-detail">
      <h4 className="insights-heading">{tf(locale, "insightsDayDetail", { day: day.day })}</h4>
      <div className="insights-stats">
        <Stat label={t(locale, "insightsVisitors")} value={day.visitors} />
        <Stat
          label={t(locale, "insightsMembers")}
          value={day.members}
          hint={`${formatPercent(day.members, day.visitors)} · ${tf(locale, "insightsGuestsN", { n: Math.max(0, day.visitors - day.members) })}`}
        />
        <Stat label={t(locale, "insightsSignups")} value={day.signups} />
        <Stat label={t(locale, "insightsPosts")} value={day.posts} />
      </div>
    </div>
  );
}
