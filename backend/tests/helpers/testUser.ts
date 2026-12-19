import bcrypt from "bcryptjs";
import type { Express } from "express";
import { nanoid } from "nanoid";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { signAccessToken } from "../../src/shared/middleware/auth.middleware.js";
import { query } from "../../src/shared/database/postgres.js";

export type TestUserSession = {
  token: string;
  user: Record<string, unknown>;
  agent: ReturnType<typeof request>;
};

function uniqueEmail(): string {
  return `vitest-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@akasavani.test`;
}

const defaultRegisterBody = {
  name: "Vitest User",
  password: "testpass123",
  state: "Andhra Pradesh",
  district: "YSR Kadapa",
  mandal: "Kadapa",
  village: "Test Village",
  language: "en" as const,
};

async function insertTestUser(
  overrides?: Partial<typeof defaultRegisterBody & { email: string }>,
): Promise<{ id: string; email: string; body: typeof defaultRegisterBody & { email: string } }> {
  const email = overrides?.email ?? uniqueEmail();
  const body = { ...defaultRegisterBody, ...overrides, email };
  const id = nanoid();
  const passwordHash = await bcrypt.hash(body.password, 10);
  await query(
    `INSERT INTO users
      (id, name, email, phone, password_hash, state, district, mandal, village, language, verified, role,
       requested_role, role_status, onboarding_done, last_login_at)
     VALUES ($1,$2,$3,'',$4,$5,$6,$7,$8,$9,false,'citizen',NULL,'none',false,NOW())`,
  [
      id,
      body.name,
      email,
      passwordHash,
      body.state,
      body.district,
      body.mandal,
      body.village,
      body.language,
    ],
  );
  return { id, email, body };
}

/** Register via POST /api/auth/register, or insert + sign access token when register is unavailable. */
export async function registerTestUser(
  app: Express = createApp(),
  overrides?: Partial<typeof defaultRegisterBody & { email: string }>,
): Promise<TestUserSession> {
  const agent = request(app);
  const email = overrides?.email ?? uniqueEmail();
  const body = { ...defaultRegisterBody, ...overrides, email };
  const res = await agent.post("/api/auth/register").send(body);
  if (res.status === 201) {
    return {
      token: String(res.body.token),
      user: res.body.user as Record<string, unknown>,
      agent,
    };
  }

  const inserted = await insertTestUser(overrides);
  const row = await query(`SELECT * FROM users WHERE id = $1`, [inserted.id]);
  const user = row.rows[0] as Record<string, unknown>;
  const { token } = signAccessToken(inserted.id);
  return { token, user, agent };
}

export function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

/** Change a test user's role (live, alerts, and circles still need elevated roles). */
export async function setUserRole(userId: string, role: string): Promise<void> {
  await query(
    `UPDATE users SET role = $2, role_status = 'none', requested_role = NULL WHERE id = $1`,
    [userId, role],
  );
}