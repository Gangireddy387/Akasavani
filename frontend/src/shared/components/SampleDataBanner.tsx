"use client";

import { useState } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { Banner, Button } from "@/shared/components/ui";

export function SampleDataBanner() {
  const { user, locale, clearSampleData } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!user || !user.sampleDataActive) {
    return null;
  }

  async function onClear() {
    setBusy(true);
    setError("");
    try {
      await clearSampleData();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotRemoveSample"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sample-data-banner">
      <Banner tone="info" size="sm" title={t(locale, "sampleBannerTitle")}>
        <div className="sample-data-banner-row">
          <p className="!m-0">{t(locale, "sampleBannerBody")}</p>
          <Button type="button" size="sm" variant="tonal" disabled={busy} onClick={onClear}>
            {busy ? t(locale, "removing") : t(locale, "removeSampleData")}
          </Button>
        </div>
        {error && <p className="field-error !mt-1">{error}</p>}
      </Banner>
    </div>
  );
}
