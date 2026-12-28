"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { track } from "@/shared/analytics/analytics";
import { Button } from "@/shared/components/ui";
import { t, type DictKey } from "@/shared/i18n/translations";
import { useAuth } from "@/shared/providers/AuthProvider";
import { SIGN_IN_PROMPT_EVENT, type SignInReason } from "./signInPrompt";

const REASON_TITLE: Partial<Record<SignInReason, DictKey>> = {
  like: "guestJoinToLike",
  comment: "guestJoinToComment",
  post: "guestJoinToPost",
  apply: "guestJoinToApply",
  rsvp: "guestJoinToRsvp",
};

/** Sheet shown when a visitor taps something that needs an account. */
export function GuestSignInSheet() {
  const { locale } = useAuth();
  const pathname = usePathname();
  const [reason, setReason] = useState<SignInReason | null>(null);

  useEffect(() => {
    function onPrompt(e: Event) {
      const detail = (e as CustomEvent<{ reason?: SignInReason }>).detail;
      setReason(detail?.reason || "general");
    }
    window.addEventListener(SIGN_IN_PROMPT_EVENT, onPrompt);
    return () => window.removeEventListener(SIGN_IN_PROMPT_EVENT, onPrompt);
  }, []);

  useEffect(() => {
    if (!reason) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setReason(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reason]);

  if (!reason) return null;

  const next = encodeURIComponent(pathname || "/app");
  const titleKey = REASON_TITLE[reason] || "guestJoinTitle";

  return (
    <div
      className="onboard-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-signin-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setReason(null);
      }}
    >
      <div className="onboard-card">
        <p className="onboard-kicker">{t(locale, "brand")}</p>
        <h2 id="guest-signin-title" className="onboard-title">
          {t(locale, titleKey)}
        </h2>
        <p className="onboard-body">{t(locale, "guestJoinBody")}</p>
        <div className="onboard-actions">
          <Button type="button" variant="ghost" onClick={() => setReason(null)}>
            {t(locale, "guestKeepBrowsing")}
          </Button>
          <Link href={`/login?next=${next}`}>
            <Button type="button" variant="outline">
              {t(locale, "login")}
            </Button>
          </Link>
          <Link
            href={`/register?next=${next}`}
            onClick={() => track("signup_started", { from: reason })}
          >
            <Button type="button">{t(locale, "register")}</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
