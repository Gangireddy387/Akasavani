"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AppShell } from "@/shared/components/AppShell";
import { BrandSplash } from "@/shared/components/BrandSplash";
import { useAuth } from "@/shared/providers/AuthProvider";

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, locale } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/");
  }, [loading, user, router]);

  if (loading) {
    return <BrandSplash locale={locale} caption="Opening your local sky…" />;
  }

  if (!user) {
    return <BrandSplash locale={locale} caption="Redirecting…" />;
  }

  return <AppShell>{children}</AppShell>;
}
