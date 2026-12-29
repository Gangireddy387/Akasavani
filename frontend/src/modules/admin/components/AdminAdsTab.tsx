"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useState } from "react";
import { Banner, Button, Chip, EmptyState, Panel, Skeleton, TextField } from "@/shared/components/ui";
import { SafeImage } from "@/shared/components/ui/SafeImage";
import { t, tf } from "@/shared/i18n/translations";
import { api, type AdSettings, type OwnAd } from "@/shared/services/api-client";
import type { Locale } from "@/shared/types/models";
import { formatRupees } from "@/shared/utils/upi";
import { AD_STATUS, adDate, adDisplayStatus } from "@/shared/ads/adStatus";
import { SponsoredCard } from "@/shared/ads/SponsoredCard";
import { adCtaHref } from "@/shared/ads/sponsored";
import { LinkActions } from "@/shared/components/LinkActions";

type Filter = "review" | "running" | "ended";

const FILTERS: { id: Filter; key: "adFilterReview" | "adFilterRunning" | "adFilterEnded" }[] = [
  { id: "review", key: "adFilterReview" },
  { id: "running", key: "adFilterRunning" },
  { id: "ended", key: "adFilterEnded" },
];

type SettingsForm = { price: string; upiVpa: string; upiName: string };

function settingsForm(settings: AdSettings): SettingsForm {
  return { price: String(settings.pricePerDayPaise / 100), upiVpa: settings.upiVpa, upiName: settings.upiName };
}

/** Super admin desk for local business ads: check the UPI payment, approve, stop, set prices. */
export function AdminAdsTab({ locale, token }: { locale: Locale; token: string }) {
  const [filter, setFilter] = useState<Filter>("review");
  const [ads, setAds] = useState<OwnAd[] | null>(null);
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [qrUrl, setQrUrl] = useState("");
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    setAds(null);
    try {
      const res = await api.adminAds(token, filter);
      setAds(res.ads);
      setForm((prev) => prev ?? settingsForm(res.settings));
      setQrUrl(res.settings.upiQrUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoad"));
    }
  }, [token, filter, locale]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(ad: OwnAd, action: "approve" | "reject" | "stop") {
    let note: string | undefined;
    if (action === "reject") {
      const reason = window.prompt(t(locale, "adRejectPrompt"));
      if (reason === null) return;
      note = reason.trim() || undefined;
    }
    setBusy(ad.id);
    setError("");
    setStatus("");
    try {
      if (action === "stop") await api.stopAd(token, ad.id);
      else await api.reviewAd(token, ad.id, action, note);
      setAds((prev) => prev?.filter((item) => item.id !== ad.id) ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoad"));
    } finally {
      setBusy("");
    }
  }

  async function onQrFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError(t(locale, "adQrTooLarge"));
      return;
    }
    setBusy("qr");
    setError("");
    setStatus("");
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error(t(locale, "couldNotLoad")));
        reader.readAsDataURL(file);
      });
      const res = await api.uploadAdQr(token, dataUrl);
      setQrUrl(res.settings.upiQrUrl);
      setStatus(t(locale, "adSettingsSaved"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoad"));
    } finally {
      setBusy("");
    }
  }

  async function removeQr() {
    if (!window.confirm(t(locale, "adRemoveQrConfirm"))) return;
    setBusy("qr");
    setError("");
    try {
      const res = await api.removeAdQr(token);
      setQrUrl(res.settings.upiQrUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoad"));
    } finally {
      setBusy("");
    }
  }

  async function saveSettings(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setBusy("settings");
    setError("");
    setStatus("");
    try {
      const res = await api.updateAdSettings(token, {
        pricePerDayRupees: Number(form.price),
        upiVpa: form.upiVpa.trim(),
        upiName: form.upiName.trim(),
      });
      setForm(settingsForm(res.settings));
      setStatus(t(locale, "adSettingsSaved"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoad"));
    } finally {
      setBusy("");
    }
  }

  return (
    <Panel id="ads" className="admin-section admin-money">
      <div className="panel-head">
        <h2 className="section-label">{t(locale, "adminAds")}</h2>
        <Button type="button" size="sm" variant="ghost" onClick={() => void load()}>
          {t(locale, "refresh")}
        </Button>
      </div>
      <p className="meta admin-desk-hint">{t(locale, "adsDeskHint")}</p>

      <div className="ads-filters" role="tablist">
        {FILTERS.map((item) => (
          <Button
            key={item.id}
            type="button"
            size="sm"
            role="tab"
            aria-selected={filter === item.id}
            variant={filter === item.id ? "primary" : "ghost"}
            onClick={() => setFilter(item.id)}
          >
            {t(locale, item.key)}
          </Button>
        ))}
      </div>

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

      {ads === null && !error ? <Skeleton lines={4} className="mt-3" /> : null}
      {ads && ads.length === 0 ? <EmptyState className="mt-3" title={t(locale, "adNoneToShow")} /> : null}
      {ads && ads.length > 0 ? (
        <ul className="ads-admin-list">
          {ads.map((ad) => {
            const shown = adDisplayStatus(ad);
            return (
              <li key={ad.id} className="ads-admin-card">
                <SponsoredCard ad={ad} locale={locale} preview />
                <div className="ads-admin-side">
                  {ad.ctaValue && ad.ctaKind !== "none" ? (
                    <LinkActions
                      locale={locale}
                      value={ad.ctaValue}
                      href={adCtaHref(ad) || ad.ctaValue}
                      kind={ad.ctaKind === "whatsapp" ? "whatsapp" : ad.ctaKind === "call" ? "phone" : "url"}
                      label={ad.ctaKind === "link" ? ad.ctaValue : undefined}
                    />
                  ) : null}
                  <div className="ads-admin-meta">
                    <span className="meta">
                      {ad.advertiserName || "—"} · {ad.district}
                    </span>
                    <span className="meta">
                      {tf(locale, "adPlanDays", { days: ad.days, amount: formatRupees(ad.amountPaise) })}
                    </span>
                    {ad.paymentRef ? (
                      <span className="meta">
                        {tf(locale, "adPaidRef", { amount: formatRupees(ad.amountPaise), ref: ad.paymentRef })}
                      </span>
                    ) : null}
                    {ad.status === "active" ? (
                      <span className="meta">
                        {tf(locale, "adStats", { views: ad.impressions, clicks: ad.clicks })}
                        {ad.endsAt ? ` · ${tf(locale, "adEndsOn", { date: adDate(ad.endsAt) })}` : ""}
                      </span>
                    ) : null}
                    {ad.reviewNote ? <span className="meta ads-note">{ad.reviewNote}</span> : null}
                  </div>
                  <div className="ads-admin-foot">
                    <Chip tone={AD_STATUS[shown].tone}>{t(locale, AD_STATUS[shown].key)}</Chip>
                    <div className="payout-row-actions">
                      {ad.status === "pending_review" ? (
                        <>
                          <Button type="button" size="sm" disabled={busy === ad.id} onClick={() => void act(ad, "approve")}>
                            {t(locale, "adApprove")}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={busy === ad.id}
                            onClick={() => void act(ad, "reject")}
                          >
                            {t(locale, "adReject")}
                          </Button>
                        </>
                      ) : null}
                      {shown === "active" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          disabled={busy === ad.id}
                          onClick={() => void act(ad, "stop")}
                        >
                          {t(locale, "adStop")}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      {form ? (
        <form className="payout-rates admin-settings-card" onSubmit={saveSettings}>
          <h2 className="section-label">{t(locale, "adSettingsTitle")}</h2>
          {!qrUrl && !form.upiVpa.trim() ? (
            <Banner tone="warning">{t(locale, "adNeedPaymentSetup")}</Banner>
          ) : null}
          <div className="ads-settings-layout">
            <div className="ads-qr-admin">
              <h3 className="section-label">{t(locale, "adUpiQr")}</h3>
              <p className="meta admin-desk-hint">{t(locale, "adUpiQrHint")}</p>
              <div className="ads-qr-row">
                {qrUrl ? <SafeImage src={qrUrl} alt={t(locale, "adUpiQr")} className="ads-qr-img" full /> : null}
                <div className="ads-qr-actions">
                  <label className={`ads-qr-upload${busy === "qr" ? " is-busy" : ""}`}>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      disabled={busy === "qr"}
                      onChange={(e) => void onQrFile(e)}
                    />
                    {t(locale, qrUrl ? "adReplaceQr" : "adUploadQr")}
                  </label>
                  {qrUrl ? (
                    <Button type="button" size="sm" variant="ghost" disabled={busy === "qr"} onClick={() => void removeQr()}>
                      {t(locale, "adRemoveQr")}
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
            <div className="payout-rates-grid ads-settings-fields">
              <TextField
                size="sm"
                type="number"
                min={0}
                step="1"
                label={t(locale, "adPricePerDay")}
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
              />
              <TextField
                size="sm"
                label={t(locale, "adUpiName")}
                value={form.upiName}
                onChange={(e) => setForm({ ...form, upiName: e.target.value })}
              />
              <TextField
                size="sm"
                className="ads-settings-span"
                label={t(locale, "adUpiIdOptional")}
                value={form.upiVpa}
                placeholder="business@upi"
                onChange={(e) => setForm({ ...form, upiVpa: e.target.value })}
              />
            </div>
          </div>
          <div className="admin-settings-actions">
            <Button type="submit" size="sm" disabled={busy === "settings"}>
              {t(locale, "adSaveSettings")}
            </Button>
          </div>
        </form>
      ) : null}
    </Panel>
  );
}
