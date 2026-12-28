import { sendNotification, setVapidDetails } from "web-push";
import { env } from "../../config/env.js";
import { query } from "../database/postgres.js";
import { logger } from "../logging/logger.js";
import { sendFcmToUser } from "./fcmPush.js";

let configured = false;

function ensureConfigured() {
  if (configured) return env.vapid.configured;
  if (!env.vapid.configured) return false;
  setVapidDetails(env.vapid.subject, env.vapid.publicKey, env.vapid.privateKey);
  configured = true;
  return true;
}

export function vapidPublicKey() {
  return env.vapid.configured ? env.vapid.publicKey : "";
}

type PushPayload = { title: string; body?: string; href?: string; tag?: string };

/** Closed-app notification to every browser subscription and Android device of the user. */
export async function sendPushToUser(userId: string, payload: PushPayload) {
  await Promise.all([
    sendWebPushToUser(userId, payload),
    sendFcmToUser(userId, payload).catch((err) => {
      logger.warn({ err, userId }, "fcm push failed");
    }),
  ]);
}

async function sendWebPushToUser(userId: string, payload: PushPayload) {
  if (!ensureConfigured()) return;
  const rows = await query<{
    id: string;
    endpoint: string;
    p256dh: string;
    auth: string;
  }>(`SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1`, [userId]);
  if (!rows.rowCount) return;

  const body = JSON.stringify({
    title: payload.title,
    body: payload.body || "",
    href: payload.href || "/app",
    tag: payload.tag || "akasavani",
  });

  await Promise.all(
    rows.rows.map(async (row) => {
      try {
        await sendNotification(
          {
            endpoint: row.endpoint,
            keys: { p256dh: row.p256dh, auth: row.auth },
          },
          body,
        );
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await query(`DELETE FROM push_subscriptions WHERE id = $1`, [row.id]).catch(() => undefined);
          return;
        }
        logger.warn({ err, userId }, "web push failed");
      }
    }),
  );
}
