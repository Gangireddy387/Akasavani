-- New self-registered accounts wait for super admin approval.
-- Existing users and admin-created accounts stay approved.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'approved';

UPDATE users
SET account_status = 'approved'
WHERE account_status IS NULL OR btrim(account_status) = '';

CREATE INDEX IF NOT EXISTS users_account_status_idx
  ON users (account_status);
