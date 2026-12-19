"use client";

import type { ReactNode } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";

/** Full-bleed auth atmosphere with brand imagery representing local voice / community. */
export function AuthStage({ children }: { children: ReactNode }) {
  const { locale } = useAuth();
  return (
    <div className="auth-stage">
      <div className="auth-stage-bg" aria-hidden>
        <span className="auth-stage-orb auth-stage-orb--a" />
        <span className="auth-stage-orb auth-stage-orb--b" />
        <span className="auth-stage-orb auth-stage-orb--c" />
        <span className="auth-stage-waves" />
        <span className="auth-stage-grain" />

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="auth-stage-hero"
          src="/brand/auth-sky.jpg"
          alt=""
          width={1600}
          height={900}
        />
      </div>
      {children}
      <p className="auth-stage-credit">
        {t(locale, "developedByCredit")}
      </p>
    </div>
  );
}
