"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Banner, Button, EmptyState, Panel, Skeleton, TextField } from "@/shared/components/ui";
import { t, tf } from "@/shared/i18n/translations";
import {
  api,
  type PayableReporter,
  type PayoutSettings,
  type ReporterPayout,
  type StoryForReview,
} from "@/shared/services/api-client";
import type { Locale } from "@/shared/types/models";
import { buildUpiPayUrl, formatRupees } from "@/shared/utils/upi";

type Props = {
  locale: Locale;
  token: string;
  isSuperAdmin: boolean;
};

type RatesForm = { story: string; bonus: string; threshold: string; minimum: string };

function ratesForm(settings: PayoutSettings): RatesForm {
  return {
    story: String(settings.storyPaise / 100),
    bonus: String(settings.viewsBonusPaise / 100),
    threshold: String(settings.viewsBonusThreshold),
    minimum: String(settings.minPayoutPaise / 100),
  };
}

/** Story pay review for admins; UPI payouts and pay rates for the super admin. */
export function AdminPayoutsTab({ locale, token, isSuperAdmin }: Props) {
  const [stories, setStories] = useState<StoryForReview[] | null>(null);
  const [payable, setPayable] = useState<PayableReporter[]>([]);
  const [payouts, setPayouts] = useState<ReporterPayout[]>([]);
  const [settings, setSettings] = useState<PayoutSettings | null>(null);
  const [rates, setRates] = useState<RatesForm | null>(null);
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const review = await api.storiesForReview(token);
      setStories(review.items);
      if (isSuperAdmin) {
        const res = await api.payableReporters(token);
        setPayable(res.reporters);
        setPayouts(res.payouts);
        setSettings(res.settings);
        setRates(ratesForm(res.settings));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoad"));
    }
  }, [token, isSuperAdmin, locale]);

  useEffect(() => {
    void load();
  }, [load]);

  async function review(story: StoryForReview, decision: "approve" | "reject") {
    let note: string | undefined;
    if (decision === "reject") {
      const reason = window.prompt(t(locale, "rejectReasonPrompt"));
      if (reason === null) return;
      note = reason.trim() || undefined;
    }
    setBusy(story.id);
    setError("");
    try {
      await api.reviewStory(token, story.id, decision, note);
      setStories((prev) => prev?.filter((s) => s.id !== story.id) ?? null);
      if (isSuperAdmin && decision === "approve") await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoad"));
    } finally {
      setBusy("");
    }
  }

  async function markPaid(row: PayableReporter) {
    const reference = window.prompt(t(locale, "upiReferencePrompt"))?.trim();
    if (!reference) return;
    setBusy(row.reporterId);
    setError("");
    setStatus("");
    try {
      await api.markPayoutPaid(token, {
        reporterId: row.reporterId,
        expectedPaise: row.amountPaise,
        reference,
      });
      setStatus(t(locale, "payoutRecorded"));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoad"));
    } finally {
      setBusy("");
    }
  }

  async function saveRates(e: FormEvent) {
    e.preventDefault();
    if (!rates) return;
    setBusy("rates");
    setError("");
    setStatus("");
    try {
      const res = await api.updatePayoutSettings(token, {
        storyRupees: Number(rates.story),
        viewsBonusRupees: Number(rates.bonus),
        viewsBonusThreshold: Math.round(Number(rates.threshold)),
        minPayoutRupees: Number(rates.minimum),
      });
      setSettings(res.settings);
      setRates(ratesForm(res.settings));
      setStatus(t(locale, "ratesSaved"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoad"));
    } finally {
      setBusy("");
    }
  }

  return (
    <Panel id="payouts" className="admin-section admin-money">
      <div className="panel-head">
        <h2 className="section-label">{t(locale, "storiesToReview")}</h2>
        <Button type="button" size="sm" variant="ghost" onClick={() => void load()}>
          {t(locale, "refresh")}
        </Button>
      </div>
      <p className="meta admin-desk-hint">{t(locale, "payoutsDeskHint")}</p>
      {error ? (
        <Banner tone="danger" className="mt-2">
          {error}
        </Banner>
      ) : null}
      {status ? (
        <Banner tone="success" className="mt-2">
          {status}
        </Banner>
      ) : null}

      {stories === null && !error ? <Skeleton lines={4} className="mt-3" /> : null}
      {stories && stories.length === 0 ? (
        <EmptyState className="mt-3" title={t(locale, "noStoriesToReview")} />
      ) : null}
      {stories && stories.length > 0 ? (
        <ul className="payout-list">
          {stories.map((story) => (
            <li key={story.id} className="payout-row">
              <div className="payout-row-main">
                <strong>{story.postTitle || t(locale, "earningPostDeleted")}</strong>
                <span className="meta">
                  {story.reporterName} · {story.district}
                  {story.viewCount != null ? ` · ${tf(locale, "viewsCount", { n: story.viewCount })}` : ""}
                </span>
                {story.postBody ? <p className="body-text payout-excerpt">{story.postBody}</p> : null}
              </div>
              <div className="payout-row-side">
                <span className="payout-amount">{formatRupees(story.amountPaise)}</span>
                <div className="payout-row-actions">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy === story.id || story.postDeleted || Boolean(story.postHidden)}
                    onClick={() => void review(story, "approve")}
                  >
                    {tf(locale, "approveForPay", { amount: formatRupees(story.amountPaise) })}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy === story.id}
                    onClick={() => void review(story, "reject")}
                  >
                    {t(locale, "rejectForPay")}
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {isSuperAdmin ? (
        <div className="admin-desk-stack">
          <section className="admin-desk-block">
            <h2 className="section-label">{t(locale, "readyToPay")}</h2>
            {payable.length === 0 ? (
              <p className="meta">{t(locale, "nothingToPay")}</p>
            ) : (
              <ul className="payout-list">
                {payable.map((row) => {
                  const belowMin = settings ? row.amountPaise < settings.minPayoutPaise : false;
                  return (
                    <li key={row.reporterId} className="payout-row">
                      <div className="payout-row-main">
                        <strong>{row.name}</strong>
                        <span className="meta">
                          {row.district} · {tf(locale, "itemsCount", { n: row.items })} ·{" "}
                          {row.upiVpa || t(locale, "noUpiId")}
                        </span>
                        {belowMin && settings ? (
                          <span className="meta">
                            {tf(locale, "belowMinimum", { amount: formatRupees(settings.minPayoutPaise) })}
                          </span>
                        ) : null}
                      </div>
                      <div className="payout-row-side">
                        <span className="payout-amount">{formatRupees(row.amountPaise)}</span>
                        <div className="payout-row-actions">
                          {row.upiVpa ? (
                            <a
                              className="payout-upi-link"
                              href={buildUpiPayUrl({
                                vpa: row.upiVpa,
                                payee: row.upiName || row.name || "Reporter",
                                amount: row.amountPaise / 100,
                                note: "Akasavani reporter payout",
                              })}
                            >
                              {tf(locale, "payViaUpi", { amount: formatRupees(row.amountPaise) })}
                            </a>
                          ) : null}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy === row.reporterId}
                            onClick={() => void markPaid(row)}
                          >
                            {t(locale, "markPaid")}
                          </Button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {rates ? (
            <form className="payout-rates admin-settings-card" onSubmit={saveRates}>
              <h2 className="section-label">{t(locale, "payoutRates")}</h2>
              <div className="payout-rates-grid">
                <TextField
                  size="sm"
                  type="number"
                  min={0}
                  step="0.5"
                  label={t(locale, "rateStory")}
                  value={rates.story}
                  onChange={(e) => setRates({ ...rates, story: e.target.value })}
                />
                <TextField
                  size="sm"
                  type="number"
                  min={0}
                  step="0.5"
                  label={t(locale, "rateBonus")}
                  value={rates.bonus}
                  onChange={(e) => setRates({ ...rates, bonus: e.target.value })}
                />
                <TextField
                  size="sm"
                  type="number"
                  min={1}
                  step="1"
                  label={t(locale, "rateThreshold")}
                  value={rates.threshold}
                  onChange={(e) => setRates({ ...rates, threshold: e.target.value })}
                />
                <TextField
                  size="sm"
                  type="number"
                  min={0}
                  step="1"
                  label={t(locale, "rateMinPayout")}
                  value={rates.minimum}
                  onChange={(e) => setRates({ ...rates, minimum: e.target.value })}
                />
              </div>
              <div className="admin-settings-actions">
                <Button type="submit" size="sm" disabled={busy === "rates"}>
                  {t(locale, "saveRates")}
                </Button>
              </div>
            </form>
          ) : null}

          {payouts.length > 0 ? (
            <section className="admin-desk-block">
              <h2 className="section-label">{t(locale, "recentPayouts")}</h2>
              <ul className="payout-list">
                {payouts.map((payout) => (
                  <li key={payout.id} className="payout-row">
                    <div className="payout-row-main">
                      <strong>{payout.reporterName || "—"}</strong>
                      <span className="meta">
                        {new Date(payout.paidAt).toLocaleDateString()} ·{" "}
                        {tf(locale, "payoutRef", { ref: payout.reference })}
                        {payout.upiVpa ? ` · ${payout.upiVpa}` : ""}
                      </span>
                    </div>
                    <div className="payout-row-side">
                      <span className="payout-amount">{formatRupees(payout.amountPaise)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}
    </Panel>
  );
}
