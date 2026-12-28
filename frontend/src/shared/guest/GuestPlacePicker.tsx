"use client";

import Link from "next/link";
import { useState } from "react";
import { track } from "@/shared/analytics/analytics";
import { PlaceSearch } from "@/shared/components/PlaceSearch";
import { Button } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";
import { useAuth } from "@/shared/providers/AuthProvider";
import type { Location } from "@/shared/types/models";
import { getDeviceLocation } from "@/shared/utils/geolocation";

/** Lets a visitor pick the district they want to read before creating an account. */
export function GuestPlacePicker({ onDone }: { onDone?: () => void }) {
  const { locale, setGuestPlace } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function choose(place: Location, method: "gps" | "search") {
    setGuestPlace(place);
    track("guest_place_set", { method, district: place.district });
    onDone?.();
  }

  async function detect() {
    setBusy(true);
    setError("");
    const found = await getDeviceLocation();
    setBusy(false);
    if (!found?.locality.district) {
      setError(t(locale, "guestGpsFailed"));
      return;
    }
    choose({ ...found.locality }, "gps");
  }

  return (
    <section className="guest-place" aria-labelledby="guest-place-title">
      <p className="onboard-kicker">{t(locale, "guestPlaceKicker")}</p>
      <h2 id="guest-place-title" className="onboard-title">
        {t(locale, "guestPlaceTitle")}
      </h2>
      <p className="onboard-body">{t(locale, "guestPlaceBody")}</p>
      <div className="guest-place-actions">
        <Button type="button" disabled={busy} onClick={() => void detect()}>
          {busy ? t(locale, "guestDetecting") : t(locale, "guestUseLocation")}
        </Button>
      </div>
      {error ? (
        <p className="meta !mt-2" role="alert">
          {error}
        </p>
      ) : null}
      <PlaceSearch
        locale={locale}
        onPick={(hit) => {
          if (!hit.district) {
            setError(t(locale, "guestPickDistrict"));
            return;
          }
          choose(
            { state: hit.state, district: hit.district, mandal: hit.mandal, village: hit.village },
            "search",
          );
        }}
      />
      <p className="meta guest-place-signin">
        {t(locale, "guestHaveAccount")}{" "}
        <Link href="/login?next=/app">{t(locale, "login")}</Link>
      </p>
    </section>
  );
}
