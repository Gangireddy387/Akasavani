"use client";

import { useState } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { Banner, Button } from "@/shared/components/ui";

export function SampleDataBanner() {
  const { user, clearSampleData } = useAuth();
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
      setError(err instanceof Error ? err.message : "Could not remove sample data");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sample-data-banner">
      <Banner tone="info" size="sm" title="Exploring with sample data">
        <div className="sample-data-banner-row">
          <p className="!m-0">
            Sample posts, jobs, events, and more are only visible to you. Remove them anytime when
            you are ready for the real feed.
          </p>
          <Button type="button" size="sm" variant="tonal" disabled={busy} onClick={onClear}>
            {busy ? "Removing…" : "Remove sample data"}
          </Button>
        </div>
        {error && <p className="field-error !mt-1">{error}</p>}
      </Banner>
    </div>
  );
}
