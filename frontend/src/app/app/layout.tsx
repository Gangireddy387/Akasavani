"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { AccountApprovalWait } from "@/shared/components/AccountApprovalWait";
import { AppShell } from "@/shared/components/AppShell";
import { BrandSplash } from "@/shared/components/BrandSplash";
import { Panel } from "@/shared/components/ui";
import { GuestPlacePicker } from "@/shared/guest/GuestPlacePicker";
import { isGuestPath } from "@/shared/guest/guestRoutes";
import { useAuth } from "@/shared/providers/AuthProvider";
import { LazyChatCallProvider } from "@/shared/providers/LazyChatCallProvider";
import { t } from "@/shared/i18n/translations";

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, locale, guestPlace } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const guestAllowed = isGuestPath(pathname);

  useEffect(() => {
    if (loading || user || guestAllowed) return;
    router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [loading, user, guestAllowed, pathname, router]);

  if (loading) {
    return <BrandSplash locale={locale} caption={t(locale, "openingLocalSky")} />;
  }

  if (!user) {
    if (!guestAllowed) {
      return <BrandSplash locale={locale} caption={t(locale, "redirecting")} />;
    }
    return (
      <AppShell>
        {guestPlace ? (
          children
        ) : (
          <Panel className="guest-place-panel">
            <GuestPlacePicker />
          </Panel>
        )}
      </AppShell>
    );
  }

  if (user.accountStatus === "pending" || user.accountStatus === "rejected") {
    return <AccountApprovalWait />;
  }

  return (
    <LazyChatCallProvider>
      <AppShell>{children}</AppShell>
    </LazyChatCallProvider>
  );
}
