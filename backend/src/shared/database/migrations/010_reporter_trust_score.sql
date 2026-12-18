-- Reporter trust score drives verified badge (unless admin locks it).
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS trust_score INTEGER NOT NULL DEFAULT 0;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS verified_locked BOOLEAN NOT NULL DEFAULT FALSE;

-- Seed: approved reporters/politicians start with a verified baseline.
UPDATE users
SET trust_score = CASE
  WHEN role IN ('admin', 'super_admin') THEN 100
  WHEN role = 'reporter' AND verified THEN 70
  WHEN role = 'politician' AND verified THEN 65
  WHEN role = 'reporter' THEN 40
  WHEN role = 'politician' THEN 35
  ELSE GREATEST(trust_score, 10)
END
WHERE trust_score = 0;
