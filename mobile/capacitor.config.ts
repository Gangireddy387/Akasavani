import type { CapacitorConfig } from "@capacitor/cli";

/**
 * The Android app loads the hosted Akasavani website (AKASAVANI_APP_URL).
 * The Next.js site in frontend/ stays the product UI for browsers and for this app.
 * After the first launch, the site's service worker can serve the shell offline.
 */
const rawUrl = process.env.AKASAVANI_APP_URL?.trim();
if (process.env.CAPACITOR_REQUIRE_URL === "true" && !rawUrl) {
  throw new Error("Set AKASAVANI_APP_URL to the HTTPS address of the Akasavani website");
}
if (process.env.CAPACITOR_REQUIRE_URL === "true" && rawUrl) {
  const host = new URL(rawUrl).hostname;
  const localHost =
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.endsWith(".local") ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);
  if (!rawUrl.startsWith("https://") || localHost) {
    throw new Error("Play Store builds need a public HTTPS AKASAVANI_APP_URL, not a local or Wi-Fi address");
  }
}

const url = rawUrl || undefined;
const host = url ? new URL(url).host : undefined;
const allowHttp = Boolean(url && url.startsWith("http://"));

const config: CapacitorConfig = {
  appId: process.env.AKASAVANI_APP_ID ?? "com.nitya.akasavani",
  appName: "Akasavani",
  webDir: "www",
  server: url
    ? {
        url,
        cleartext: allowHttp,
        allowNavigation: host ? [host] : [],
      }
    : undefined,
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: process.env.AKASAVANI_APP_DEBUG === "true",
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: "#0b3d4a",
      showSpinner: false,
    },
    StatusBar: {
      backgroundColor: "#0b3d4a",
      style: "DARK",
    },
    SystemBars: {
      insetsHandling: "css",
      initialViewportFitValueHint: "cover",
    },
  },
};

export default config;
