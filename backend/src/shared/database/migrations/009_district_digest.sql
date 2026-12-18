-- Queued district events — flushed into one in-app digest notification per user.
CREATE TABLE IF NOT EXISTS district_digest_events (
  id          TEXT PRIMARY KEY,
  district    TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('job', 'alert')),
  title       TEXT NOT NULL,
  href        TEXT,
  ref_id      TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS district_digest_district_idx
  ON district_digest_events (LOWER(district), created_at ASC);
