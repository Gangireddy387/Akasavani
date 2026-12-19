ALTER TABLE circles
  ADD COLUMN IF NOT EXISTS owner_id TEXT REFERENCES users(id) ON DELETE SET NULL;

UPDATE circles c
SET owner_id = sub.user_id
FROM (
  SELECT DISTINCT ON (circle_id) circle_id, user_id
  FROM user_circles
  ORDER BY circle_id, user_id
) sub
WHERE c.id = sub.circle_id AND c.owner_id IS NULL;

CREATE INDEX IF NOT EXISTS circles_owner_idx ON circles (owner_id);
