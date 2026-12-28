const NATIVE_PUSH_TOKEN_KEY = "akasavani_native_push_token";

/** True inside the Android app shell (Capacitor injects its bridge before page scripts run). */
export function isNativeShell(): boolean {
  if (typeof window === "undefined") return false;
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export function readNativePushToken(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(NATIVE_PUSH_TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function saveNativePushToken(token: string) {
  try {
    localStorage.setItem(NATIVE_PUSH_TOKEN_KEY, token);
  } catch {
    /* storage unavailable: the token is re-issued on next launch */
  }
}
