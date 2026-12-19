CREATE TABLE IF NOT EXISTS phone_otps (
  phone       TEXT PRIMARY KEY,
  code_hash   TEXT NOT NULL,
  purpose     TEXT NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
