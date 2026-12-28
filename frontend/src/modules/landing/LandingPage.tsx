"use client";

import "@/styles/04-auth-landing.css";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { BrandSplash } from "@/shared/components/BrandSplash";
import { BrandWordmark } from "@/shared/components/BrandWordmark";
import { LanguageSwitch } from "@/shared/components/LanguageSwitch";
import { safeNextPath } from "@/shared/utils/safeNextPath";
import { Banner } from "@/shared/components/ui";
import { track } from "@/shared/analytics/analytics";

export default function LandingPage() {
  const { user, loading, locale, setLocale } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeNextPath(searchParams.get("next"));
  const loginHref = nextPath === "/app" ? "/login" : `/login?next=${encodeURIComponent(nextPath)}`;
  const registerHref =
    nextPath === "/app" ? "/register" : `/register?next=${encodeURIComponent(nextPath)}`;

  useEffect(() => {
    if (!loading && user) router.replace(nextPath);
  }, [loading, user, router, nextPath]);

  if (loading) {
    return <BrandSplash locale={locale} caption={t(locale, "openingLocalSky")} />;
  }

  if (user) {
    return <BrandSplash locale={locale} caption={t(locale, "redirecting")} />;
  }

  return (
    <div className="landing">
      <section className="landing-hero">
        <div className="landing-hero-media" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/auth-sky.jpg"
            alt=""
            className="landing-hero-photo"
            width={1600}
            height={900}
          />
        </div>
        <div className="landing-hero-veil" aria-hidden />
        <div className="landing-hero-sheen" aria-hidden />

        <header className="landing-top">
          <LanguageSwitch locale={locale} onChange={setLocale} tone="inverse" />
          <Link href={loginHref} className="landing-signin">
            {t(locale, "login")}
          </Link>
        </header>

        {searchParams.get("removed") === "1" && (
          <div className="landing-removed" role="status">
            <Banner tone="warning" title={t(locale, "accountRemovedTitle")}>
              {t(locale, "accountRemovedBody")}
            </Banner>
          </div>
        )}

        <div className="landing-hero-bottom">
          <div className="landing-hero-copy">
            <BrandWordmark className="landing-brand" locale={locale} />
            <p className="landing-tagline">{t(locale, "tagline")}</p>
            <div className="landing-cta">
              <Link
                href={registerHref}
                className="landing-cta-primary"
                onClick={() => track("signup_started", { from: "landing" })}
              >
                {t(locale, "register")}
              </Link>
              <Link href="/app" className="landing-cta-secondary">
                {t(locale, "explore")}
              </Link>
            </div>
          </div>
        </div>

        <p className="landing-credit">
          {t(locale, "developedByCredit")}
        </p>
      </section>

      <section className="landing-next">
        <div className="landing-next-inner">
          <h2 className="landing-next-title">{t(locale, "landingTitle")}</h2>
          <p className="landing-next-body">{t(locale, "landingBody")}</p>

          <div className="landing-feature-grid">
            <article className="landing-feature">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/auth-feed.jpg" alt="" width={640} height={640} />
              <div>
                <h3>{t(locale, "landingFeedTitle")}</h3>
                <p>{t(locale, "landingFeedBody")}</p>
              </div>
            </article>
            <article className="landing-feature">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/auth-community.jpg" alt="" width={640} height={640} />
              <div>
                <h3>{t(locale, "landingCirclesTitle")}</h3>
                <p>{t(locale, "landingCirclesBody")}</p>
              </div>
            </article>
            <article className="landing-feature">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/auth-sky.jpg" alt="" width={1600} height={900} />
              <div>
                <h3>{t(locale, "landingServicesTitle")}</h3>
                <p>{t(locale, "landingServicesBody")}</p>
              </div>
            </article>
          </div>

          <ul className="landing-points">
            <li>{t(locale, "landingPointFeed")}</li>
            <li>{t(locale, "landingPointCircles")}</li>
            <li>{t(locale, "landingPointServices")}</li>
            <li>{t(locale, "landingPointTrust")}</li>
          </ul>
          <p className="meta mt-4">
            <Link href="/privacy">{t(locale, "privacy")}</Link>
            {" · "}
            <Link href="/community-guidelines">{t(locale, "communityGuidelines")}</Link>
          </p>
        </div>
      </section>
    </div>
  );
}
