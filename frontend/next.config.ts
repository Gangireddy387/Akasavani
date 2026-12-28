import type { NextConfig } from "next";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function hostFromEnvUrl(raw: string | undefined): string | null {
  if (!raw?.trim()) return null;
  try {
    const withProto = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
    return new URL(withProto.replace(/\/api\/?$/, "")).hostname;
  } catch {
    return null;
  }
}

function originFromEnvUrl(raw: string | undefined): string | null {
  if (!raw?.trim()) return null;
  try {
    const withProto = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
    return new URL(withProto.replace(/\/api\/?$/, "")).origin;
  } catch {
    return null;
  }
}

const apiHost =
  hostFromEnvUrl(process.env.NEXT_PUBLIC_API_URL) || "localhost";
const apiOrigin =
  originFromEnvUrl(process.env.NEXT_PUBLIC_API_URL) || "http://localhost:5000";
const apiWsOrigin = apiOrigin.replace(/^http/, "ws");
const cdnHost = hostFromEnvUrl(process.env.NEXT_PUBLIC_CDN_URL);
const cdnOrigin = originFromEnvUrl(process.env.NEXT_PUBLIC_CDN_URL);
const isDev = process.env.NODE_ENV !== "production";
const extraHosts = (process.env.NEXT_PUBLIC_MEDIA_HOSTS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const extraOrigins = extraHosts.flatMap((host) => [`https://${host}`, `http://${host}`]);

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  [
    "img-src 'self' data: blob:",
    apiOrigin,
    "https://images.unsplash.com",
    cdnOrigin || "",
    ...extraOrigins,
  ]
    .filter(Boolean)
    .join(" "),
  ["media-src 'self' blob:", apiOrigin, "https://radio.garden", cdnOrigin || "", ...extraOrigins]
    .filter(Boolean)
    .join(" "),
  [
    "connect-src 'self'",
    apiOrigin,
    apiWsOrigin,
    cdnOrigin || "",
    "https://*.ingest.sentry.io",
    "https://*.ingest.de.sentry.io",
    ...extraOrigins,
  ]
    .filter(Boolean)
    .join(" "),
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const remotePatterns: NonNullable<NextConfig["images"]>["remotePatterns"] = [
  { protocol: "http", hostname: "localhost", pathname: "/uploads/**" },
  { protocol: "https", hostname: "localhost", pathname: "/uploads/**" },
  { protocol: "http", hostname: "127.0.0.1", pathname: "/uploads/**" },
  { protocol: "https", hostname: "127.0.0.1", pathname: "/uploads/**" },
  { protocol: "https", hostname: apiHost, pathname: "/uploads/**" },
  { protocol: "http", hostname: apiHost, pathname: "/uploads/**" },
  { protocol: "https", hostname: "images.unsplash.com" },
];

if (cdnHost) {
  remotePatterns.push(
    { protocol: "https", hostname: cdnHost, pathname: "/**" },
    { protocol: "http", hostname: cdnHost, pathname: "/**" },
  );
}

for (const host of extraHosts) {
  remotePatterns.push(
    { protocol: "https", hostname: host, pathname: "/**" },
    { protocol: "http", hostname: host, pathname: "/**" },
  );
}

for (const host of (process.env.NEXT_ALLOWED_DEV_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)) {
  remotePatterns.push(
    { protocol: "https", hostname: host, pathname: "/uploads/**" },
    { protocol: "http", hostname: host, pathname: "/uploads/**" },
  );
}

const lanDevHost = hostFromEnvUrl(process.env.NEXT_PUBLIC_API_URL);
const allowedDevOrigins = [
  ...(process.env.NEXT_ALLOWED_DEV_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  lanDevHost && lanDevHost !== "localhost" && lanDevHost !== "127.0.0.1" ? lanDevHost : "",
  "192.168.*.*",
  "10.*.*.*",
].filter(Boolean);

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname, ".."),
  allowedDevOrigins,
  experimental: {
    viewTransition: true,
  },
  images: {
    remotePatterns,
  },
  async rewrites() {
    return [{ source: "/.well-known/assetlinks.json", destination: "/well-known/assetlinks" }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
