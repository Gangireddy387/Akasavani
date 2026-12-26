"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AccountApprovalWait } from "@/shared/components/AccountApprovalWait";
import { AppShell } from "@/shared/components/AppShell";
import { BrandSplash } from "@/shared/components/BrandSplash";
import { useAuth } from "@/shared/providers/AuthProvider";
import { LazyChatCallProvider } from "@/shared/providers/LazyChatCallProvider";
import { t } from "@/shared/i18n/translations";

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, locale } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/");
  }, [loading, user, router]);

  if (loading) {
    return <BrandSplash locale={locale} caption={t(locale, "openingLocalSky")} />;
  }

  if (!user) {
    return <BrandSplash locale={locale} caption={t(locale, "redirecting")} />;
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
