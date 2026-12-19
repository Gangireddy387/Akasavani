"use client";

import { useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { roleLabel } from "@/shared/utils/roles";
import { t, tf } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { Banner, Button } from "@/shared/components/ui";

type Step = { title: string; body: string };

function stepsForRole(locale: Locale, role?: string, pendingRole?: string | null): Step[] {
  const pending =
    pendingRole === "reporter" || pendingRole === "politician"
      ? [
          {
            title: t(locale, "rolePendingTitle"),
            body: tf(locale, "rolePendingBody", {
              role: roleLabel(pendingRole, locale),
            }),
          },
        ]
      : [];

  if (role === "reporter") {
    return [
      ...pending,
      { title: t(locale, "onboardFeedTitle"), body: t(locale, "onboardFeedBody") },
      { title: t(locale, "onboardChatTitle"), body: t(locale, "onboardChatBody") },
      { title: t(locale, "onboardServicesTitle"), body: t(locale, "onboardServicesBody") },
      { title: t(locale, "onboardRadioTitle"), body: t(locale, "onboardRadioBody") },
      { title: t(locale, "onboardSampleTitle"), body: t(locale, "onboardSampleBody") },
    ];
  }

  if (role === "politician") {
    return [
      ...pending,
      { title: t(locale, "onboardDeskTitle"), body: t(locale, "onboardDeskBody") },
      { title: t(locale, "onboardScheduleTitle"), body: t(locale, "onboardScheduleBody") },
      { title: t(locale, "onboardCirclesTitle"), body: t(locale, "onboardCirclesBody") },
      { title: t(locale, "onboardReachTitle"), body: t(locale, "onboardReachBody") },
      { title: t(locale, "onboardSampleTitle"), body: t(locale, "onboardSampleBody") },
    ];
  }

  return [
    ...pending,
    { title: t(locale, "onboardWelcomeTitle"), body: t(locale, "onboardWelcomeBody") },
    { title: t(locale, "onboardFeedFirstTitle"), body: t(locale, "onboardFeedFirstBody") },
    { title: t(locale, "onboardTalkTitle"), body: t(locale, "onboardTalkBody") },
    { title: t(locale, "onboardLocalServicesTitle"), body: t(locale, "onboardLocalServicesBody") },
    { title: t(locale, "onboardSampleTitle"), body: t(locale, "onboardSampleCitizenBody") },
  ];
}

export function OnboardingGuide() {
  const { user, locale, completeOnboarding } = useAuth();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);

  const steps = useMemo(
    () =>
      stepsForRole(
        locale,
        user?.role,
        user?.roleStatus === "pending" ? user?.requestedRole : null,
      ),
    [locale, user?.role, user?.roleStatus, user?.requestedRole],
  );

  if (!user || user.onboardingDone || user.role === "super_admin" || user.role === "admin") {
    return null;
  }

  const current = steps[step] || steps[0];
  const last = step >= steps.length - 1;

  async function finish() {
    setBusy(true);
    try {
      await completeOnboarding();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="onboard-overlay" role="dialog" aria-modal="true" aria-label={t(locale, "onboardGuide")}>
      <div className="onboard-card">
        <p className="onboard-kicker">
          {tf(locale, "onboardKicker", { role: roleLabel(user.role, locale) })}
          {user.roleStatus === "pending" && user.requestedRole
            ? ` · ${tf(locale, "onboardRequested", { role: roleLabel(user.requestedRole, locale) })}`
            : ""}
        </p>
        <h2 className="onboard-title">{current.title}</h2>
        <p className="onboard-body">{current.body}</p>

        {user.roleStatus === "pending" && step === 0 && (
          <Banner tone="info" size="sm" className="mt-3" title={t(locale, "waitingApproval")}>
            {t(locale, "waitingApprovalBody")}
          </Banner>
        )}

        <div className="onboard-dots" aria-hidden>
          {steps.map((_, i) => (
            <span key={i} className={i === step ? "is-on" : ""} />
          ))}
        </div>

        <div className="onboard-actions">
          {step > 0 && (
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setStep((s) => s - 1)}>
              {t(locale, "back")}
            </Button>
          )}
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void finish()}>
            {t(locale, "skip")}
          </Button>
          {!last ? (
            <Button type="button" disabled={busy} onClick={() => setStep((s) => s + 1)}>
              {t(locale, "next")}
            </Button>
          ) : (
            <Button type="button" disabled={busy} onClick={() => void finish()}>
              {busy ? t(locale, "saving") : t(locale, "startExploring")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
