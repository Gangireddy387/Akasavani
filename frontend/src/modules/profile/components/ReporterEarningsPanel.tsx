"use client";

import { useEffect, useState } from "react";
import { api, type MyEarnings, type ReporterEarning } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t, tf, type DictKey } from "@/shared/i18n/translations";
import { Banner, Chip, Panel, Skeleton } from "@/shared/components/ui";
import { formatRupees } from "@/shared/utils/upi";

const STATUS_KEYS: Record<ReporterEarning["status"], DictKey> = {
  pending: "earningStatusPending",
  approved: "earningStatusApproved",
  rejected: "earningStatusRejected",
  paid: "earningStatusPaid",
};

const STATUS_TONES = {
  pending: "neutral",
  approved: "primary",
  rejected: "error",
  paid: "success",
} as const;

function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** A reporter's pay: totals, the current rates, recent stories and payments received. */
export function ReporterEarningsPanel({ token }: { token: string | null }) {
  const { locale } = useAuth();
  const [data, setData] = useState<MyEarnings | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api
      .myEarnings(token)
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : t(locale, "couldNotLoad")));
    return () => {
      cancelled = true;
    };
  }, [token, locale]);

  return (
    <Panel id="earnings">
      <div className="panel-head">
        <h2 className="section-label">{t(locale, "earningsTitle")}</h2>
      </div>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {!data && !error ? <Skeleton lines={4} /> : null}
      {data ? (
        <>
          <p className="meta !mt-0">
            {tf(locale, "earningsHint", {
              story: formatRupees(data.settings.storyPaise),
              bonus: formatRupees(data.settings.viewsBonusPaise),
              views: data.settings.viewsBonusThreshold.toLocaleString("en-IN"),
            })}
          </p>
          <div className="earnings-totals">
            <div>
              <span>{t(locale, "earningsPending")}</span>
              <strong>{formatRupees(data.totals.pending.paise)}</strong>
            </div>
            <div className="is-ready">
              <span>{t(locale, "earningsApproved")}</span>
              <strong>{formatRupees(data.totals.approved.paise)}</strong>
            </div>
            <div>
              <span>{t(locale, "earningsPaid")}</span>
              <strong>{formatRupees(data.totals.paid.paise)}</strong>
            </div>
          </div>
          <p className="meta">
            {tf(locale, "earningsMinPayout", { amount: formatRupees(data.settings.minPayoutPaise) })}
          </p>
          {!data.hasUpi ? (
            <Banner tone="warning" className="mt-2">
              {t(locale, "earningsAddUpi")}
            </Banner>
          ) : null}

          {data.earnings.length === 0 ? (
            <p className="meta mt-3">{t(locale, "earningsEmpty")}</p>
          ) : (
            <ul className="earnings-list">
              {data.earnings.map((item) => (
                <li key={item.id}>
                  <div className="earnings-item-main">
                    <strong>{item.postTitle || t(locale, "earningPostDeleted")}</strong>
                    <span className="meta">
                      {t(locale, item.kind === "story" ? "earningStory" : "earningViewsBonus")} ·{" "}
                      {shortDate(item.createdAt)}
                      {item.viewCount != null ? ` · ${tf(locale, "viewsCount", { n: item.viewCount })}` : ""}
                    </span>
                    {item.status === "rejected" && item.note ? (
                      <span className="meta earnings-note">{item.note}</span>
                    ) : null}
                  </div>
                  <div className="earnings-item-side">
                    <strong>{formatRupees(item.amountPaise)}</strong>
                    <Chip tone={STATUS_TONES[item.status]}>{t(locale, STATUS_KEYS[item.status])}</Chip>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {data.payouts.length > 0 ? (
            <>
              <h3 className="section-label mt-4">{t(locale, "payoutsHistory")}</h3>
              <ul className="earnings-list">
                {data.payouts.map((payout) => (
                  <li key={payout.id}>
                    <div className="earnings-item-main">
                      <strong>{formatRupees(payout.amountPaise)}</strong>
                      <span className="meta">
                        {shortDate(payout.paidAt)} · {tf(locale, "payoutRef", { ref: payout.reference })}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </>
      ) : null}
    </Panel>
  );
}
