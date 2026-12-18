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

const apiHost =
  hostFromEnvUrl(process.env.NEXT_PUBLIC_API_URL) || "localhost";
const cdnHost = hostFromEnvUrl(process.env.NEXT_PUBLIC_CDN_URL);
const extraHosts = (process.env.NEXT_PUBLIC_MEDIA_HOSTS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const remotePatterns: NonNullable<NextConfig["images"]>["remotePatterns"] = [
  { protocol: "http", hostname: "localhost", pathname: "/uploads/**" },
  { protocol: "http", hostname: "127.0.0.1", pathname: "/uploads/**" },
  { protocol: "https", hostname: apiHost, pathname: "/uploads/**" },
  { protocol: "http", hostname: apiHost, pathname: "/uploads/**" },
  { protocol: "https", hostname: "images.unsplash.com" },
  { protocol: "https", hostname: "i.pravatar.cc" },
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

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname, ".."),
  experimental: {
    viewTransition: true,
  },
  images: {
    remotePatterns,
  },
};

export default nextConfig;
