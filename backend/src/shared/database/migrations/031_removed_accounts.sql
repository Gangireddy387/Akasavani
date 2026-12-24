CREATE TABLE IF NOT EXISTS removed_accounts (
  email TEXT PRIMARY KEY,
  phone TEXT NOT NULL DEFAULT '',
  removed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS removed_accounts_phone_idx
  ON removed_accounts (phone)
  WHERE phone <> '';

INSERT INTO removed_accounts (email, phone)
SELECT DISTINCT lower(before_json->>'email'), ''
FROM audit_events
WHERE action = 'user.delete'
  AND COALESCE(before_json->>'email', '') <> ''
  AND NOT EXISTS (
    SELECT 1 FROM users u
    WHERE lower(u.email) = lower(audit_events.before_json->>'email')
  )
ON CONFLICT (email) DO NOTHING;
