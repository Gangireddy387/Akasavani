"use client";

import "@/styles/04-auth-landing.css";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { BrandSplash } from "@/shared/components/BrandSplash";
import { BrandWordmark } from "@/shared/components/BrandWordmark";

export default function LandingPage() {
  const { user, loading, locale } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) router.replace("/app");
  }, [loading, user, router]);

  if (loading) {
    return <BrandSplash locale={locale} caption="Opening your local sky…" />;
  }

  if (user) {
    return <BrandSplash locale={locale} caption="Taking you in…" />;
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
          <Link href="/login" className="landing-signin">
            {t(locale, "login")}
          </Link>
        </header>

        <div className="landing-hero-bottom">
          <div className="landing-hero-copy">
            <BrandWordmark className="landing-brand" locale={locale} />
            <p className="landing-tagline">{t(locale, "tagline")}</p>
            <div className="landing-cta">
              <Link href="/register" className="landing-cta-primary">
                {t(locale, "register")}
              </Link>
              <Link href="/login" className="landing-cta-secondary">
                {t(locale, "explore")}
              </Link>
            </div>
          </div>
        </div>

        <p className="landing-credit">Developed by: Gangireddy Yerrmreddy</p>
      </section>

      <section className="landing-next">
        <div className="landing-next-inner">
          <h2 className="landing-next-title">Local news. Whole India.</h2>
          <p className="landing-next-body">
            Hyperlocal feed, circles, civic reports, jobs, and events — in English, Telugu, and
            Hindi. Built for every district, not one region alone.
          </p>

          <div className="landing-feature-grid">
            <article className="landing-feature">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/auth-feed.jpg" alt="" width={640} height={640} />
              <div>
                <h3>Hyperlocal feed</h3>
                <p>Village → mandal → district news, live, and verified local reports.</p>
              </div>
            </article>
            <article className="landing-feature">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/auth-community.jpg" alt="" width={640} height={640} />
              <div>
                <h3>Circles &amp; community</h3>
                <p>Join parties, civic groups, and neighbourhood circles near you.</p>
              </div>
            </article>
            <article className="landing-feature">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/auth-sky.jpg" alt="" width={1600} height={900} />
              <div>
                <h3>Jobs, events &amp; civic</h3>
                <p>Local services desk — hire, gather, and raise issues in your area.</p>
              </div>
            </article>
          </div>

          <ul className="landing-points">
            <li>Village → mandal → district feed</li>
            <li>Circles for politics &amp; community</li>
            <li>Jobs, events &amp; civic desk</li>
            <li>Verified local + safer reporting</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
