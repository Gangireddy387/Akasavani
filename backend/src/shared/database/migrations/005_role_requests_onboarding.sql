-- Role requests at registration + first-visit onboarding flag

ALTER TABLE users ADD COLUMN IF NOT EXISTS requested_role TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS role_status TEXT NOT NULL DEFAULT 'none';
ALTER TABLE users ADD COLUMN IF NOT EXISTS onboarding_done BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE users
SET role_status = 'none'
WHERE role_status IS NULL OR btrim(role_status) = '';
