import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { query } from "../../shared/database/postgres.js";
import { closeDirectChatsForUser } from "../chat/abandonedChats.js";
import { rememberRemovedAccount } from "./removedAccounts.js";
import { revokeAllRefreshTokensForUser } from "../../shared/auth/refreshTokens.js";
import { getIdPhotoFile, pressIdDir } from "../press/press.service.js";

const uploadsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../data/uploads");

const MEDIA_QUERIES = [
  `SELECT avatar AS url FROM users WHERE id = $1`,
  `SELECT media_url AS url FROM posts WHERE author_id = $1`,
  `SELECT jsonb_array_elements_text(COALESCE(media_urls, '[]'::jsonb)) AS url FROM posts WHERE author_id = $1`,
  `SELECT poster_url AS url FROM posts WHERE author_id = $1`,
  `SELECT media_url AS url FROM jobs WHERE posted_by = $1`,
  `SELECT jsonb_array_elements_text(COALESCE(media_urls, '[]'::jsonb)) AS url FROM jobs WHERE posted_by = $1`,
  `SELECT media_url AS url FROM events WHERE organizer_id = $1`,
  `SELECT jsonb_array_elements_text(COALESCE(media_urls, '[]'::jsonb)) AS url FROM events WHERE organizer_id = $1`,
  `SELECT media_url AS url FROM civic_reports WHERE user_id = $1`,
  `SELECT jsonb_array_elements_text(COALESCE(media_urls, '[]'::jsonb)) AS url FROM civic_reports WHERE user_id = $1`,
  `SELECT media_url AS url FROM civic_report_updates WHERE user_id = $1`,
  `SELECT jsonb_array_elements_text(COALESCE(media_urls, '[]'::jsonb)) AS url FROM civic_report_updates WHERE user_id = $1`,
  `SELECT media_url AS url FROM live_sessions WHERE host_id = $1`,
  `SELECT attachment_url AS url FROM messages WHERE sender_id = $1`,
  `SELECT media_url AS url FROM classifieds WHERE posted_by = $1`,
  `SELECT jsonb_array_elements_text(COALESCE(media_urls, '[]'::jsonb)) AS url FROM classifieds WHERE posted_by = $1`,
];

function uploadFileName(raw: unknown): string | null {
  const value = String(raw || "");
  const match = value.match(/\/uploads\/([A-Za-z0-9._-]+)/);
  if (!match) return null;
  const name = match[1];
  if (!name || name.includes("..")) return null;
  return name;
}

async function removeQuietly(filePath: string) {
  try {
    await fs.rm(filePath, { force: true });
  } catch {
    /* file may already be gone */
  }
}

async function collectUploadNames(userId: string): Promise<string[]> {
  const names = new Set<string>();
  for (const sql of MEDIA_QUERIES) {
    try {
      const found = await query<{ url: string | null }>(sql, [userId]);
      for (const row of found.rows) {
        const name = uploadFileName(row.url);
        if (name) names.add(name);
      }
    } catch {
      /* a table may be missing on an older database */
    }
  }
  return [...names];
}

export async function assertAccountCanBeDeleted(userId: string, role: string) {
  if (role !== "super_admin") return;
  const others = await query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM users WHERE role = 'super_admin' AND id <> $1 AND COALESCE(banned, false) = false`,
    [userId],
  );
  if (Number(others.rows[0]?.n || 0) === 0) {
    const err = new Error("The last super admin account cannot be deleted");
    (err as Error & { status: number }).status = 409;
    throw err;
  }
}

export async function deleteUserAccount(userId: string) {
  const found = await query<{ email: string; phone: string }>(
    `SELECT email, phone FROM users WHERE id = $1`,
    [userId],
  );
  if (!found.rowCount) return false;

  const email = String(found.rows[0].email || "");
  const phone = String(found.rows[0].phone || "");
  const uploads = await collectUploadNames(userId);
  const pressPhoto = await getIdPhotoFile(userId);

  await query(`DELETE FROM email_otps WHERE email = $1`, [email]);
  if (phone) {
    await query(`DELETE FROM phone_otps WHERE phone = $1`, [phone]).catch(() => undefined);
  }
  await query(`DELETE FROM classifieds WHERE posted_by = $1`, [userId]).catch(() => undefined);
  await closeDirectChatsForUser(userId);
  await rememberRemovedAccount(email, phone);
  await revokeAllRefreshTokensForUser(userId);

  const deleted = await query(`DELETE FROM users WHERE id = $1`, [userId]);
  if (!deleted.rowCount) return false;

  await Promise.all(uploads.map((name) => removeQuietly(path.join(uploadsDir, name))));
  if (pressPhoto) {
    await removeQuietly(path.join(pressIdDir, path.basename(pressPhoto)));
  }
  return true;
}
