import fs from "fs";
import type { Messaging } from "firebase-admin/messaging";
import { env } from "../../config/env.js";
import { query } from "../database/postgres.js";
import { logger } from "../logging/logger.js";

/** Android channel created by the app on first launch; keep in sync with NativeBridge. */
export const FCM_ANDROID_CHANNEL = "akasavani_default";

const DEAD_TOKEN_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
  "messaging/invalid-argument",
]);

let messagingPromise: Promise<Messaging | null> | null = null;

function readServiceAccount(): Record<string, string> | null {
  try {
    const raw = env.fcm.serviceAccountJson
      ? env.fcm.serviceAccountJson.startsWith("{")
        ? env.fcm.serviceAccountJson
        : Buffer.from(env.fcm.serviceAccountJson, "base64").toString("utf8")
      : fs.readFileSync(env.fcm.serviceAccountFile, "utf8");
    return JSON.parse(raw) as Record<string, string>;
  } catch (err) {
    logger.error({ err }, "FCM service account could not be read");
    return null;
  }
}

async function loadMessaging(): Promise<Messaging | null> {
  if (!env.fcm.configured) return null;
  const account = readServiceAccount();
  if (!account) return null;
  const { cert, getApps, initializeApp } = await import("firebase-admin/app");
  const { getMessaging } = await import("firebase-admin/messaging");
  const app =
    getApps().find((a) => a.name === "akasavani-fcm") ||
    initializeApp({ credential: cert(account) }, "akasavani-fcm");
  return getMessaging(app);
}

function messaging() {
  if (!messagingPromise) messagingPromise = loadMessaging();
  return messagingPromise;
}

export function fcmConfigured() {
  return env.fcm.configured;
}

export async function sendFcmToUser(
  userId: string,
  payload: { title: string; body?: string; href?: string; tag?: string },
) {
  const client = await messaging();
  if (!client) return;
  const rows = await query<{ id: string; token: string }>(
    `SELECT id, token FROM device_push_tokens WHERE user_id = $1`,
    [userId],
  );
  if (!rows.rowCount) return;

  const tag = payload.tag || "akasavani";
  const result = await client.sendEachForMulticast({
    tokens: rows.rows.map((r) => r.token),
    notification: { title: payload.title, body: payload.body || "" },
    data: { href: payload.href || "/app", tag },
    android: {
      priority: "high",
      notification: { channelId: FCM_ANDROID_CHANNEL, tag },
    },
  });

  const dead: string[] = [];
  result.responses.forEach((res, i) => {
    if (res.success) return;
    const code = res.error?.code || "";
    if (DEAD_TOKEN_CODES.has(code)) dead.push(rows.rows[i].id);
    else logger.warn({ err: res.error, userId }, "fcm push failed");
  });
  if (dead.length) {
    await query(`DELETE FROM device_push_tokens WHERE id = ANY($1::text[])`, [dead]).catch(
      () => undefined,
    );
  }
}
