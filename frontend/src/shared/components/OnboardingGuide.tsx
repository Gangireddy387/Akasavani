"use client";

import { useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { roleLabel } from "@/shared/utils/roles";
import { Banner, Button } from "@/shared/components/ui";

type Step = { title: string; body: string };

function stepsForRole(role?: string, pendingRole?: string | null): Step[] {
  const pending =
    pendingRole === "reporter" || pendingRole === "politician"
      ? [
          {
            title: "Role request pending",
            body: `You asked to join as ${roleLabel(pendingRole)}. A super admin will approve it. Until then you explore as a citizen.`,
          },
        ]
      : [];

  if (role === "reporter") {
    return [
      ...pending,
      {
        title: "Your local feed",
        body: "Swipe news from your village → mandal → district. Post verified local updates from Compose.",
      },
      {
        title: "Messages & circles",
        body: "Chat with neighbours, join circles, and keep conversations local.",
      },
      {
        title: "Jobs, events & civic",
        body: "Share openings and gatherings, and help escalate civic issues in your area.",
      },
      {
        title: "Radio & live",
        body: "Listen to South India radio, and go live when something important is happening.",
      },
      {
        title: "Try with sample data",
        body: "Private sample posts help you explore first. Remove them from the banner or Profile when you want a clean feed.",
      },
    ];
  }

  if (role === "politician") {
    return [
      ...pending,
      {
        title: "Your local desk",
        body: "Follow district chatter, then speak to your ward through circles and scheduled broadcasts.",
      },
      {
        title: "Schedule live / press meet",
        body: "Book Live or Press meet (needs admin approval). Instant live is for reporters.",
      },
      {
        title: "Circles & civic",
        body: "Create party/community circles and watch civic reports from your locality.",
      },
      {
        title: "Stay reachable",
        body: "Messages and profile privacy keep you connected without leaving your district.",
      },
      {
        title: "Try with sample data",
        body: "Private sample posts help you explore first. Remove them from the banner or Profile when you want a clean feed.",
      },
    ];
  }

  // citizen + pending elevated roles
  return [
    ...pending,
    {
      title: "Welcome to Akasavani",
      body: "This is your hyperlocal home — news, chat, jobs, events, civic voice, and radio for your place.",
    },
    {
      title: "Local feed first",
      body: "Open Local feed to swipe stories near you. Change location anytime from your profile.",
    },
    {
      title: "Talk & discover",
      body: "Messages for DMs, Circles for communities, Radio for live stations across South India.",
    },
    {
      title: "Local services",
      body: "Jobs, Events, Civic, Alerts, and Classifieds help your village get things done — share on WhatsApp anytime.",
    },
    {
      title: "Try with sample data",
      body: "We loaded private sample posts for you so every feature feels real. When you are ready, tap Remove sample data on the banner or in Profile.",
    },
  ];
}

export function OnboardingGuide() {
  const { user, completeOnboarding } = useAuth();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);

  const steps = useMemo(
    () =>
      stepsForRole(
        user?.role,
        user?.roleStatus === "pending" ? user?.requestedRole : null,
      ),
    [user?.role, user?.roleStatus, user?.requestedRole],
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
    <div className="onboard-overlay" role="dialog" aria-modal="true" aria-label="App guide">
      <div className="onboard-card">
        <p className="onboard-kicker">
          Quick guide · {roleLabel(user.role)}
          {user.roleStatus === "pending" && user.requestedRole
            ? ` · requested ${roleLabel(user.requestedRole)}`
            : ""}
        </p>
        <h2 className="onboard-title">{current.title}</h2>
        <p className="onboard-body">{current.body}</p>

        {user.roleStatus === "pending" && step === 0 && (
          <Banner tone="info" size="sm" className="mt-3" title="Waiting for approval">
            You can explore the app now. Posting powers unlock after a super admin approves your role.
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
              Back
            </Button>
          )}
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void finish()}>
            Skip
          </Button>
          {!last ? (
            <Button type="button" disabled={busy} onClick={() => setStep((s) => s + 1)}>
              Next
            </Button>
          ) : (
            <Button type="button" disabled={busy} onClick={() => void finish()}>
              {busy ? "Saving…" : "Start exploring"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
