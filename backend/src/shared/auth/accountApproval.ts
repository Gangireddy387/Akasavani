import { query } from "../database/postgres.js";

export const ACCOUNT_PENDING_CODE = "ACCOUNT_PENDING";
export const ACCOUNT_REJECTED_CODE = "ACCOUNT_REJECTED";

export function normalizeAccountStatus(value: unknown): "pending" | "approved" | "rejected" {
  const status = String(value || "approved");
  if (status === "pending" || status === "rejected") return status;
  return "approved";
}

export function isAccountApproved(value: unknown): boolean {
  return normalizeAccountStatus(value) === "approved";
}

export function accountApprovalBody(status: unknown) {
  const normalized = normalizeAccountStatus(status);
  if (normalized === "rejected") {
    return {
      error: "This account was not approved",
      code: ACCOUNT_REJECTED_CODE,
    };
  }
  return {
    error: "This account is waiting for super admin approval",
    code: ACCOUNT_PENDING_CODE,
  };
}

export async function getAccountStatus(userId: string): Promise<"pending" | "approved" | "rejected"> {
  const id = String(userId || "").trim();
  if (!id) return "approved";
  const res = await query<{ account_status: string }>(
    `SELECT COALESCE(account_status, 'approved') AS account_status FROM users WHERE id = $1`,
    [id],
  );
  return normalizeAccountStatus(res.rows[0]?.account_status);
}
