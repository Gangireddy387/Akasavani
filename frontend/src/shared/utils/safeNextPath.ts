/** Only in-app paths are allowed as post-login redirects. */
export function safeNextPath(raw: string | null | undefined, fallback = "/app"): string {
  const value = String(raw || "").trim();
  if (!value.startsWith("/")) return fallback;
  if (value.startsWith("//") || value.includes("://")) return fallback;
  if (value === "/app" || value.startsWith("/app/")) {
    return value.split("#")[0] || fallback;
  }
  const pathOnly = value.split("#")[0].split("?")[0];
  if (pathOnly === "/delete-account") return "/delete-account";
  return fallback;
}
