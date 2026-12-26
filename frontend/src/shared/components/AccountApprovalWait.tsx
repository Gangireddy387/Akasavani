"use client";

import { useEffect, useState } from "react";
import { AuthStage } from "@/shared/components/AuthStage";
import { BrandWordmark } from "@/shared/components/BrandWordmark";
import { Banner, Button } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";
import { useAuth } from "@/shared/providers/AuthProvider";

export function AccountApprovalWait() {
  const { user, locale, logout, refresh } = useAuth();
  const [busy, setBusy] = useState(false);
  const rejected = user?.accountStatus === "rejected";

  useEffect(() => {
    if (rejected) return;
    const timer = window.setInterval(() => {
      void refresh();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [refresh, rejected]);

  return (
    <AuthStage>
      <div className="auth-shell">
        <div className="glass auth-card auth-card--lifted">
          <BrandWordmark locale={locale} />
          <h1 className="auth-title">
            {t(locale, rejected ? "accountRejectedTitle" : "accountPendingTitle")}
          </h1>
          <p className="auth-sub">
            {t(locale, rejected ? "accountRejectedBody" : "accountPendingBody")}
          </p>
          <Banner
            tone={rejected ? "danger" : "info"}
            size="sm"
            className="mt-3"
            title={t(locale, rejected ? "accountRejectedTitle" : "accountPendingTitle")}
          >
            {user?.email || user?.name}
          </Banner>
          <div className="mt-4 grid gap-2">
            {!rejected ? (
              <Button
                type="button"
                className="w-full"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void refresh().finally(() => setBusy(false));
                }}
              >
                {t(locale, "checkApproval")}
              </Button>
            ) : null}
            <Button type="button" variant="ghost" className="w-full" onClick={logout}>
              {t(locale, "logout")}
            </Button>
          </div>
        </div>
      </div>
    </AuthStage>
  );
}
