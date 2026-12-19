CREATE TABLE IF NOT EXISTS alert_reports (
  id          TEXT PRIMARY KEY,
  alert_id    TEXT NOT NULL REFERENCES local_alerts(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason      TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (alert_id, user_id)
);

CREATE INDEX IF NOT EXISTS alert_reports_alert_idx
  ON alert_reports (alert_id, created_at DESC);
