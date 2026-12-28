"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { track } from "@/shared/analytics/analytics";
import { useAuth } from "@/shared/providers/AuthProvider";
import { api } from "@/shared/services/api-client";
import { isNativeShell, readNativePushToken, saveNativePushToken } from "./nativePushToken";

/** Must match FCM_ANDROID_CHANNEL on the API. */
const PUSH_CHANNEL_ID = "akasavani_default";

type ListenerHandle = { remove: () => Promise<void> };

/** In-app path for links to this site; null for other hosts. */
function appPathFromUrl(raw: string): string | null {
  try {
    const url = new URL(raw, window.location.origin);
    if (url.host !== window.location.host) return null;
    return `${url.pathname}${url.search}${url.hash}` || "/";
  } catch {
    return null;
  }
}

/**
 * Android app wiring: notification channel, FCM registration per account,
 * notification taps, and App Links (shared akasavani links open inside the app).
 */
export function NativeBridge() {
  const { user, token } = useAuth();
  const router = useRouter();
  const routerRef = useRef(router);
  const tokenRef = useRef(token);
  const [deviceToken, setDeviceToken] = useState("");

  routerRef.current = router;
  tokenRef.current = token;

  useEffect(() => {
    if (!isNativeShell()) return;
    setDeviceToken(readNativePushToken());

    function open(path: string | null) {
      if (!path) return;
      const here = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (path !== here) routerRef.current.push(path);
    }

    let cancelled = false;
    const handles: ListenerHandle[] = [];
    const keep = (handle: ListenerHandle) => {
      if (cancelled) void handle.remove();
      else handles.push(handle);
    };

    void (async () => {
      const { Capacitor } = await import("@capacitor/core");

      if (Capacitor.isPluginAvailable("App")) {
        const { App } = await import("@capacitor/app");
        keep(
          await App.addListener("appUrlOpen", ({ url }) => {
            const path = appPathFromUrl(url);
            if (path) track("app_link_opened", { path: path.split("?")[0] });
            open(path);
          }),
        );
        const launch = await App.getLaunchUrl().catch(() => undefined);
        if (launch?.url) open(appPathFromUrl(launch.url));
      }

      if (Capacitor.isPluginAvailable("PushNotifications")) {
        const { PushNotifications } = await import("@capacitor/push-notifications");
        await PushNotifications.createChannel({
          id: PUSH_CHANNEL_ID,
          name: "Akasavani",
          description: "Local alerts, messages, and account updates",
          importance: 4,
          visibility: 1,
        }).catch(() => undefined);
        keep(
          await PushNotifications.addListener("registration", ({ value }) => {
            saveNativePushToken(value);
            setDeviceToken(value);
          }),
        );
        keep(
          await PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
            const data = (notification.data || {}) as { href?: string; tag?: string };
            track("push_opened", { tag: data.tag || null });
            open(data.href ? appPathFromUrl(data.href) : "/app");
          }),
        );
      }
    })();

    return () => {
      cancelled = true;
      for (const handle of handles) void handle.remove();
    };
  }, []);

  // Ask once per signed-in session; Android remembers a denial, so this only prompts the first time.
  useEffect(() => {
    if (!user?.id || !isNativeShell()) return;
    void (async () => {
      const { Capacitor } = await import("@capacitor/core");
      if (!Capacitor.isPluginAvailable("PushNotifications")) return;
      const { PushNotifications } = await import("@capacitor/push-notifications");
      let perm = await PushNotifications.checkPermissions();
      if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") {
        perm = await PushNotifications.requestPermissions();
        track("push_permission", { result: perm.receive });
      }
      if (perm.receive === "granted") await PushNotifications.register();
    })().catch(() => undefined);
  }, [user?.id]);

  // Keyed on the account, not the access token, which rotates every few minutes.
  useEffect(() => {
    const access = tokenRef.current;
    if (!user?.id || !deviceToken || !access) return;
    void api.registerDevicePush(access, deviceToken).catch(() => undefined);
  }, [user?.id, deviceToken]);

  return null;
}
