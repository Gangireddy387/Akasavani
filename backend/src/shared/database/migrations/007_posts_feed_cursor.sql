-- Feed keyset pagination: ORDER BY created_at DESC, id DESC
CREATE INDEX IF NOT EXISTS idx_posts_created_id
  ON posts (created_at DESC, id DESC);

-- Common locality-scoped feeds
CREATE INDEX IF NOT EXISTS idx_posts_district_created
  ON posts (district, created_at DESC, id DESC)
  WHERE COALESCE(hidden, false) = false;
