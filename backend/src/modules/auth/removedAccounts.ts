import { query } from "../../shared/database/postgres.js";

export const ACCOUNT_REMOVED_CODE = "ACCOUNT_REMOVED";
export const ACCOUNT_REMOVED_MESSAGE = "Your account was removed. You have been signed out.";

export function accountRemovedBody() {
  return { error: ACCOUNT_REMOVED_MESSAGE, code: ACCOUNT_REMOVED_CODE };
}

function phoneDigits(phone: string) {
  return String(phone || "").replace(/\D/g, "").slice(-10);
}

export async function rememberRemovedAccount(email: string, phone: string) {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized) return;
  await query(
    `INSERT INTO removed_accounts (email, phone, removed_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (email) DO UPDATE
       SET phone = EXCLUDED.phone, removed_at = NOW()`,
    [normalized, phoneDigits(phone)],
  );
}

export async function clearRemovedAccount(email: string, phone: string) {
  const normalized = String(email || "").trim().toLowerCase();
  const digits = phoneDigits(phone);
  await query(
    `DELETE FROM removed_accounts
     WHERE email = $1
        OR ($2 <> '' AND phone = $2)`,
    [normalized, digits],
  );
}

export async function emailWasRemoved(email: string) {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized) return false;
  const found = await query(`SELECT 1 FROM removed_accounts WHERE email = $1`, [normalized]);
  return Boolean(found.rowCount);
}

export async function phoneWasRemoved(phone: string) {
  const digits = phoneDigits(phone);
  if (digits.length !== 10) return false;
  const found = await query(`SELECT 1 FROM removed_accounts WHERE phone = $1 LIMIT 1`, [digits]);
  return Boolean(found.rowCount);
}

export async function userStillExists(userId: string) {
  const id = String(userId || "").trim();
  if (!id) return false;
  const found = await query(`SELECT 1 FROM users WHERE id = $1`, [id]);
  return Boolean(found.rowCount);
}
