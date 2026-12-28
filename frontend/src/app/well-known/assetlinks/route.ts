import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

/**
 * Digital Asset Links for Android App Links, served at /.well-known/assetlinks.json
 * (see the rewrite in next.config.ts). List both the Play App Signing key and the
 * upload key in ANDROID_CERT_SHA256, comma-separated.
 */
export function GET() {
  const packageName = (process.env.ANDROID_APP_PACKAGE || "com.nitya.akasavani").trim();
  const fingerprints = (process.env.ANDROID_CERT_SHA256 || "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s) => FINGERPRINT.test(s));

  const body = fingerprints.length
    ? [
        {
          relation: ["delegate_permission/common.handle_all_urls"],
          target: {
            namespace: "android_app",
            package_name: packageName,
            sha256_cert_fingerprints: fingerprints,
          },
        },
      ]
    : [];

  return NextResponse.json(body, {
    headers: { "Cache-Control": "public, max-age=3600" },
  });
}
