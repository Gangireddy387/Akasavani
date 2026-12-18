-- Email becomes the login identifier; phone stays optional for contact/display.

ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT;

UPDATE users
SET email = lower(phone) || '@akasavani.local'
WHERE email IS NULL OR btrim(email) = '';

ALTER TABLE users ALTER COLUMN email SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users (lower(email));

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_phone_key;

ALTER TABLE users ALTER COLUMN phone DROP NOT NULL;
ALTER TABLE users ALTER COLUMN phone SET DEFAULT '';

UPDATE users SET phone = COALESCE(phone, '');

CREATE UNIQUE INDEX IF NOT EXISTS users_phone_unique
  ON users (phone)
  WHERE phone IS NOT NULL AND btrim(phone) <> '';

CREATE TABLE IF NOT EXISTS email_otps (
  email       TEXT PRIMARY KEY,
  code_hash   TEXT NOT NULL,
  purpose     TEXT NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
