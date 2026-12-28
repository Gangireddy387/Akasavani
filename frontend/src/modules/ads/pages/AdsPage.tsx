"use client";

import "@/styles/07-chat.css";
import "@/styles/09-misc.css";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { api, type AdCtaKind, type AdPlans, type OwnAd } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t, tf } from "@/shared/i18n/translations";
import {
  Banner,
  Button,
  Chip,
  EmptyState,
  ImageUploadField,
  PageHeader,
  Panel,
  Select,
  Skeleton,
  TextArea,
  TextField,
} from "@/shared/components/ui";
import { SponsoredCard } from "@/shared/ads/SponsoredCard";
import { buildUpiPayUrl, formatRupees } from "@/shared/utils/upi";
import { track } from "@/shared/analytics/analytics";
import { AD_STATUS, adDate, adDisplayStatus } from "@/shared/ads/adStatus";
import { SafeImage } from "@/shared/components/ui/SafeImage";
import { resolveMediaUrl } from "@/shared/utils/mediaUrl";
import type { Locale } from "@/shared/types/models";

/** One payment detail the business must type into their UPI app, with a copy button. */
function PayFact({ label, value, shown, locale }: { label: string; value: string; shown?: string; locale: Locale }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="ads-pay-fact">
      <dt>{label}</dt>
      <dd>
        <strong>{shown ?? value}</strong>
        <button
          type="button"
          className="ads-copy"
          onClick={() => {
            void navigator.clipboard?.writeText(value).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {t(locale, copied ? "adCopied" : "adCopy")}
        </button>
      </dd>
    </div>
  );
}

const EMPTY_FORM = {
  businessName: "",
  headline: "",
  body: "",
  ctaKind: "call" as AdCtaKind,
  ctaValue: "",
  days: 7,
};

/** Self-serve local ads: a business creates an ad, pays by UPI and waits for approval. */
export default function AdsPage() {
  const { locale, token, user } = useAuth();
  const district = user?.location?.district || "";
  const [plans, setPlans] = useState<AdPlans | null>(null);
  const [ads, setAds] = useState<OwnAd[] | null>(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [uploadReset, setUploadReset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [reference, setReference] = useState("");

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const [planRes, mine] = await Promise.all([api.adPlans(token), api.myAds(token)]);
      setPlans(planRes);
      setAds(mine.ads);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoad"));
    }
  }, [token, locale]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const open = Boolean(plans?.upiVpa || plans?.upiQrUrl);
  const paying = ads?.find((ad) => ad.id === payingId && ad.status === "awaiting_payment") || null;

  async function createAd(event: FormEvent) {
    event.preventDefault();
    if (!token || busy) return;
    setBusy(true);
    setError("");
    try {
      let imageUrl: string | undefined;
      if (imageUrls[0]) {
        imageUrl = (await api.uploadImage(token, imageUrls[0], "ad.jpg")).url;
      }
      const res = await api.createAd(token, {
        businessName: form.businessName,
        headline: form.headline,
        body: form.body,
        imageUrl,
        ctaKind: form.ctaKind,
        ctaValue: form.ctaKind === "none" ? undefined : form.ctaValue,
        days: form.days,
      });
      track("ad_create");
      setForm(EMPTY_FORM);
      setImageUrls([]);
      setUploadReset((n) => n + 1);
      setAds((prev) => [res.ad, ...(prev || [])]);
      setPayingId(res.ad.id);
      setReference("");
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoad"));
    } finally {
      setBusy(false);
    }
  }

  async function submitPayment(event: FormEvent) {
    event.preventDefault();
    if (!token || !paying || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await api.submitAdPayment(token, paying.id, reference);
      setAds((prev) => (prev || []).map((ad) => (ad.id === res.ad.id ? res.ad : ad)));
      setPayingId(null);
      setReference("");
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoad"));
    } finally {
      setBusy(false);
    }
  }

  async function cancel(ad: OwnAd) {
    if (!token || busy) return;
    setBusy(true);
    try {
      const res = await api.cancelAd(token, ad.id);
      setAds((prev) => (prev || []).map((item) => (item.id === res.ad.id ? res.ad : item)));
      if (payingId === ad.id) setPayingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoad"));
    } finally {
      setBusy(false);
    }
  }

  const ctaNeedsValue = form.ctaKind !== "none";
  const ctaLabel = form.ctaKind === "link" ? t(locale, "adCtaUrl") : t(locale, "adCtaPhone");

  return (
    <div className="page-stack ads-page">
      <PageHeader
        title={t(locale, "advertiseTitle")}
        subtitle={tf(locale, "advertiseHint", { district: district || "—" })}
      />
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {!plans && !error ? <Skeleton lines={5} /> : null}

      {plans && !open ? <Banner tone="info">{t(locale, "adNotOpen")}</Banner> : null}

      {paying && plans ? (
        <Panel className="ads-pay">
          <h2 className="section-label">{tf(locale, "adPayTitle", { amount: formatRupees(paying.amountPaise) })}</h2>
          <p className="meta">
            {plans.upiQrUrl
              ? tf(locale, "adPayScanHint", { name: plans.upiName })
              : tf(locale, "adPayHint", { upi: plans.upiVpa, name: plans.upiName, note: `AKS-AD-${paying.id}` })}
          </p>
          {plans.upiQrUrl ? (
            <div className="ads-qr-pay">
              <SafeImage src={plans.upiQrUrl} alt={t(locale, "adUpiQr")} className="ads-qr-img" full />
              <a
                className="ads-qr-save"
                href={resolveMediaUrl(plans.upiQrUrl)}
                target="_blank"
                rel="noopener noreferrer"
                download="akasavani-upi-qr.png"
              >
                {t(locale, "adSaveQr")}
              </a>
            </div>
          ) : null}
          <dl className="ads-pay-facts">
            <PayFact label={t(locale, "adPayAmount")} value={(paying.amountPaise / 100).toFixed(2)} shown={formatRupees(paying.amountPaise)} locale={locale} />
            <PayFact label={t(locale, "adPayNote")} value={`AKS-AD-${paying.id}`} locale={locale} />
            {plans.upiVpa ? <PayFact label={t(locale, "adUpiId")} value={plans.upiVpa} locale={locale} /> : null}
          </dl>
          {plans.upiVpa ? (
            <a
              className="ads-pay-link"
              href={buildUpiPayUrl({
                vpa: plans.upiVpa,
                payee: plans.upiName,
                amount: paying.amountPaise / 100,
                note: `AKS-AD-${paying.id}`,
              })}
            >
              {t(locale, "adPayNow")}
            </a>
          ) : null}
          <form className="ads-pay-form" onSubmit={submitPayment}>
            <TextField
              size="sm"
              label={t(locale, "adPaymentRef")}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              minLength={6}
              maxLength={64}
              required
            />
            <Button type="submit" size="sm" disabled={busy || reference.trim().length < 6}>
              {t(locale, "adSubmitPayment")}
            </Button>
          </form>
        </Panel>
      ) : null}

      {plans && open && !paying ? (
        <Panel>
          <form className="ads-form" onSubmit={createAd}>
            <TextField
              size="sm"
              label={t(locale, "adBusinessName")}
              value={form.businessName}
              onChange={(e) => setForm((p) => ({ ...p, businessName: e.target.value }))}
              minLength={2}
              maxLength={60}
              required
            />
            <TextField
              size="sm"
              label={t(locale, "adHeadline")}
              value={form.headline}
              onChange={(e) => setForm((p) => ({ ...p, headline: e.target.value }))}
              minLength={4}
              maxLength={70}
              required
            />
            <TextArea
              size="sm"
              label={t(locale, "adBody")}
              value={form.body}
              onChange={(e) => setForm((p) => ({ ...p, body: e.target.value }))}
              maxLength={180}
            />
            <ImageUploadField
              resetKey={uploadReset}
              label={t(locale, "adImage")}
              maxImages={1}
              onFramedUrlsChange={setImageUrls}
            />
            <Select
              size="sm"
              label={t(locale, "adCtaKind")}
              value={form.ctaKind}
              onChange={(e) => setForm((p) => ({ ...p, ctaKind: e.target.value as AdCtaKind, ctaValue: "" }))}
              options={[
                { value: "call", label: t(locale, "adCallNow") },
                { value: "whatsapp", label: t(locale, "adWhatsApp") },
                { value: "link", label: t(locale, "adCtaLink") },
                { value: "none", label: t(locale, "adCtaNone") },
              ]}
            />
            {ctaNeedsValue ? (
              <TextField
                size="sm"
                label={ctaLabel}
                value={form.ctaValue}
                inputMode={form.ctaKind === "link" ? "url" : "tel"}
                onChange={(e) => setForm((p) => ({ ...p, ctaValue: e.target.value }))}
                required
              />
            ) : null}
            <fieldset className="ads-plans">
              <legend className="section-label">{t(locale, "adPlan")}</legend>
              {plans.plans.map((plan) => (
                <label key={plan.days} className={`ads-plan${form.days === plan.days ? " is-selected" : ""}`}>
                  <input
                    type="radio"
                    name="ad-plan"
                    value={plan.days}
                    checked={form.days === plan.days}
                    onChange={() => setForm((p) => ({ ...p, days: plan.days }))}
                  />
                  {tf(locale, "adPlanDays", { days: plan.days, amount: formatRupees(plan.amountPaise) })}
                </label>
              ))}
            </fieldset>
            {form.headline.trim() ? (
              <SponsoredCard
                locale={locale}
                preview
                ad={{
                  id: "preview",
                  businessName: form.businessName || "—",
                  headline: form.headline,
                  body: form.body,
                  imageUrl: imageUrls[0] || null,
                  ctaKind: form.ctaKind,
                  ctaValue: null,
                  district,
                }}
              />
            ) : null}
            <Button type="submit" disabled={busy}>
              {t(locale, "adCreate")}
            </Button>
          </form>
        </Panel>
      ) : null}

      {ads ? (
        <Panel>
          <h2 className="section-label">{t(locale, "adMyAds")}</h2>
          {ads.length === 0 ? (
            <EmptyState title={t(locale, "adNoAds")} />
          ) : (
            <ul className="ads-list">
              {ads.map((ad) => {
                const status = adDisplayStatus(ad);
                return (
                  <li key={ad.id}>
                    <div className="ads-item-main">
                      <strong>{ad.headline}</strong>
                      <span className="meta">
                        {ad.businessName} · {tf(locale, "adPlanDays", { days: ad.days, amount: formatRupees(ad.amountPaise) })}
                      </span>
                      {ad.status === "active" ? (
                        <span className="meta">
                          {tf(locale, "adStats", { views: ad.impressions, clicks: ad.clicks })}
                          {ad.endsAt && ad.running ? ` · ${tf(locale, "adEndsOn", { date: adDate(ad.endsAt) })}` : ""}
                        </span>
                      ) : null}
                      {ad.status === "rejected" && ad.reviewNote ? (
                        <span className="meta ads-note">{ad.reviewNote}</span>
                      ) : null}
                    </div>
                    <div className="ads-item-side">
                      <Chip tone={AD_STATUS[status].tone}>{t(locale, AD_STATUS[status].key)}</Chip>
                      {ad.status === "awaiting_payment" && open && payingId !== ad.id ? (
                        <Button size="sm" variant="tonal" onClick={() => setPayingId(ad.id)}>
                          {t(locale, "adPayNow")}
                        </Button>
                      ) : null}
                      {ad.status === "awaiting_payment" || ad.status === "pending_review" ? (
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void cancel(ad)}>
                          {t(locale, "adCancel")}
                        </Button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      ) : null}
    </div>
  );
}
