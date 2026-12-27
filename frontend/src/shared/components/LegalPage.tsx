"use client";

import "@/styles/04-auth-landing.css";

import Link from "next/link";
import type { ReactNode } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { AuthStage } from "@/shared/components/AuthStage";
import { BrandWordmark } from "@/shared/components/BrandWordmark";
import { LanguageSwitch } from "@/shared/components/LanguageSwitch";

export function LegalPage({
  title,
  children,
  links,
}: {
  title: string;
  children: ReactNode;
  links: { href: string; label: string }[];
}) {
  const { locale, setLocale } = useAuth();

  return (
    <AuthStage>
      <main className="legal-page">
        <div className="legal-shell">
          <article className="glass legal-card auth-card--lifted">
            <div className="legal-card-top">
              <Link href="/" className="auth-brand">
                <BrandWordmark locale={locale} />
              </Link>
              <LanguageSwitch locale={locale} onChange={setLocale} />
            </div>
            <h1>{title}</h1>
            <div className="legal-body">{children}</div>
            <nav className="legal-links" aria-label={t(locale, "brand")}>
              {links.map((link) => (
                <Link key={link.href} href={link.href}>
                  {link.label}
                </Link>
              ))}
            </nav>
          </article>
        </div>
      </main>
    </AuthStage>
  );
}
