CREATE TABLE IF NOT EXISTS classified_reports (
  id          TEXT PRIMARY KEY,
  listing_id  TEXT NOT NULL REFERENCES classifieds(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason      TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (listing_id, user_id)
);

CREATE INDEX IF NOT EXISTS classified_reports_listing_idx
  ON classified_reports (listing_id, created_at DESC);

CREATE INDEX IF NOT EXISTS classifieds_status_idx
  ON classifieds (status, created_at DESC);
