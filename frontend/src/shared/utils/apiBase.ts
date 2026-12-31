function configuredApiUrl() {
  const raw = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api").replace(/\/$/, "");
  return /\/api$/i.test(raw) ? raw : `${raw}/api`;
}

function isLocalHost(hostname: string) {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)
  );
}

/** Browser calls stay on the page origin during local HTTPS, so one accepted certificate is enough. */
export function apiBaseUrl() {
  const configured = configuredApiUrl();
  if (typeof window === "undefined") return configured;
  if (window.location.protocol === "https:" && isLocalHost(window.location.hostname)) {
    return `${window.location.origin}/api`;
  }
  return configured;
}

export function apiOrigin() {
  return apiBaseUrl().replace(/\/api\/?$/, "");
}
