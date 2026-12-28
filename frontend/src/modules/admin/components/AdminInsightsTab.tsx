"use client";

import { useCallback, useEffect, useState } from "react";
import { Banner, Button, Panel, Skeleton } from "@/shared/components/ui";
import { t, tf, type DictKey } from "@/shared/i18n/translations";
import { api, type AnalyticsSummary } from "@/shared/services/api-client";
import type { Locale } from "@/shared/types/models";

type Props = {
  locale: Locale;
  token: string;
};

const RANGES = [7, 30, 90] as const;

function pct(rate: number | null) {
  return rate == null ? "—" : `${Math.round(rate * 100)}%`;
}

function share(part: number, whole: number) {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—";
}

function waitLabel(locale: Locale, minutes: number | null) {
  if (minutes == null) return "—";
  if (minutes < 60) return tf(locale, "insightsMinutes", { n: Math.round(minutes) });
  return tf(locale, "insightsHours", { n: Math.round((minutes / 60) * 10) / 10 });
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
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
}: {
  rows: { key: string; label: string; value: number }[];
  empty: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="meta">{empty}</p>;
  return (
    <ul className="insights-bars">
      {rows.map((row) => (
        <li key={row.key}>
          <span className="insights-bar-label">{row.label}</span>
          <span className="insights-bar-track" aria-hidden>
            <span style={{ width: `${(row.value / max) * 100}%` }} />
          </span>
          <strong>{row.value}</strong>
        </li>
      ))}
    </ul>
  );
}

/** Super-admin growth dashboard: active people, join funnel, retention. */
export function AdminInsightsTab({ locale, token }: Props) {
  const [days, setDays] = useState<number>(30);
  const [data, setData] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await api.analyticsSummary(token, days));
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
  const funnelSteps: { key: DictKey; value: number }[] = funnel
    ? [
        { key: "insightsLanding", value: funnel.landing },
        { key: "insightsGuestBrowse", value: funnel.guestBrowse },
        { key: "insightsSignupStarted", value: funnel.signupStarted },
        { key: "insightsRegistered", value: funnel.registered },
        { key: "insightsApproved", value: funnel.approved },
      ]
    : [];
  const maxDaily = Math.max(1, ...(data?.daily || []).map((d) => d.visitors));

  return (
    <Panel id="insights" className="admin-section insights">
      <div className="panel-head">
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
      <p className="meta !mt-0">{t(locale, "insightsHint")}</p>

      {error ? <Banner tone="danger" size="sm" title={error} /> : null}

      {loading && !data ? (
        <div className="mt-3 space-y-3" aria-busy>
          <Skeleton className="h-16 w-full" />
          <Skeleton lines={4} />
        </div>
      ) : data ? (
        <div className={`insights-body ${loading ? "is-refreshing" : ""}`}>
          <section>
            <h3 className="insights-heading">{t(locale, "insightsActive")}</h3>
            <div className="insights-stats">
              <Stat
                label={t(locale, "insightsDau")}
                value={data.active.dau}
                hint={tf(locale, "insightsMembersN", { n: data.active.dauMembers })}
              />
              <Stat
                label={t(locale, "insightsWau")}
                value={data.active.wau}
                hint={tf(locale, "insightsMembersN", { n: data.active.wauMembers })}
              />
              <Stat
                label={t(locale, "insightsMau")}
                value={data.active.mau}
                hint={tf(locale, "insightsMembersN", { n: data.active.mauMembers })}
              />
              <Stat
                label={t(locale, "insightsStickiness")}
                value={share(data.active.dau, data.active.mau)}
                hint={t(locale, "insightsStickinessHint")}
              />
            </div>
          </section>

          <section>
            <h3 className="insights-heading">{t(locale, "insightsFunnel")}</h3>
            <ol className="insights-funnel">
              {funnelSteps.map((step, i) => (
                <li key={step.key}>
                  <span>{t(locale, step.key)}</span>
                  <strong>{step.value}</strong>
                  <em>{i === 0 ? "" : share(step.value, funnelSteps[i - 1].value)}</em>
                </li>
              ))}
            </ol>
            <div className="insights-stats">
              <Stat label={t(locale, "insightsPendingNow")} value={funnel?.pendingNow ?? 0} />
              <Stat
                label={t(locale, "insightsAvgApproval")}
                value={waitLabel(locale, funnel?.avgApprovalMinutes ?? null)}
                hint={t(locale, "insightsAvgApprovalHint")}
              />
            </div>
          </section>

          <section>
            <h3 className="insights-heading">{t(locale, "insightsRetention")}</h3>
            <div className="insights-stats">
              {(["d1", "d7", "d30"] as const).map((key) => (
                <Stat
                  key={key}
                  label={t(locale, key === "d1" ? "insightsD1" : key === "d7" ? "insightsD7" : "insightsD30")}
                  value={pct(data.retention[key].rate)}
                  hint={tf(locale, "insightsEligible", { n: data.retention[key].eligible })}
                />
              ))}
            </div>
          </section>

          <section>
            <h3 className="insights-heading">{t(locale, "insightsDaily")}</h3>
            <div className="insights-daily" role="img" aria-label={t(locale, "insightsDaily")}>
              {data.daily.map((d) => (
                <span
                  key={d.day}
                  className="insights-daily-bar"
                  style={{ height: `${Math.max(4, (d.visitors / maxDaily) * 100)}%` }}
                  title={tf(locale, "insightsDayTip", {
                    day: d.day,
                    visitors: d.visitors,
                    members: d.members,
                    signups: d.signups,
                    posts: d.posts,
                  })}
                />
              ))}
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="admin-audit-table">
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
                  {[...data.daily].reverse().slice(0, 14).map((d) => (
                    <tr key={d.day}>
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
            <section>
              <h3 className="insights-heading">{t(locale, "insightsPlatforms")}</h3>
              <BarList
                empty={t(locale, "insightsNoData")}
                rows={data.platforms.map((p) => ({
                  key: p.platform,
                  label: p.platform,
                  value: p.visitors,
                }))}
              />
            </section>
            <section>
              <h3 className="insights-heading">{t(locale, "insightsDistricts")}</h3>
              <BarList
                empty={t(locale, "insightsNoData")}
                rows={data.districts.map((d) => ({
                  key: d.district,
                  label: d.district,
                  value: d.visitors,
                }))}
              />
            </section>
            <section>
              <h3 className="insights-heading">{t(locale, "insightsTopEvents")}</h3>
              <BarList
                empty={t(locale, "insightsNoData")}
                rows={data.topEvents.map((e) => ({ key: e.name, label: e.name, value: e.count }))}
              />
            </section>
          </div>
        </div>
      ) : null}
    </Panel>
  );
}
