CREATE TABLE IF NOT EXISTS civic_report_updates (
  id          TEXT PRIMARY KEY,
  report_id   TEXT NOT NULL REFERENCES civic_reports(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL DEFAULT 'note',
  body        TEXT NOT NULL DEFAULT '',
  media_url   TEXT,
  media_urls  JSONB NOT NULL DEFAULT '[]'::jsonb,
  status      TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS civic_report_updates_report_idx
  ON civic_report_updates (report_id, created_at ASC);
