/** App pages a visitor can read before signing in. Everything else under /app needs an account. */
const GUEST_SECTIONS = [
  "/app/services",
  "/app/jobs",
  "/app/events",
  "/app/civic",
  "/app/alerts",
  "/app/classifieds",
  "/app/weather",
  "/app/mandi",
];

export function isGuestPath(pathname: string): boolean {
  if (pathname === "/app" || pathname === "/app/") return true;
  return GUEST_SECTIONS.some((base) => pathname === base || pathname.startsWith(`${base}/`));
}
