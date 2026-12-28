"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/shared/providers/AuthProvider";
import { setAnalyticsToken, track } from "./analytics";

const APP_OPEN_KEY = "akasavani_app_open_sent";

export function AnalyticsRegister() {
  const pathname = usePathname();
  const { token, loading, place } = useAuth();

  useEffect(() => {
    setAnalyticsToken(token);
  }, [token]);

  useEffect(() => {
    // Wait for the session restore so the first view is tied to the member, not a guest.
    if (loading) return;
    try {
      if (!sessionStorage.getItem(APP_OPEN_KEY)) {
        sessionStorage.setItem(APP_OPEN_KEY, "1");
        track("app_open");
      }
    } catch {
      /* private mode: skip the session marker */
    }
    track("page_view", token ? undefined : { district: place?.district || null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, loading]);

  return null;
}
