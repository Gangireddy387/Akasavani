-- Local alerts, classifieds, notifications, UPI tips

ALTER TABLE users ADD COLUMN IF NOT EXISTS upi_vpa TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS upi_name TEXT;

CREATE TABLE IF NOT EXISTS local_alerts (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  kind        TEXT NOT NULL DEFAULT 'general',
  severity    TEXT NOT NULL DEFAULT 'info',
  state       TEXT NOT NULL,
  district    TEXT NOT NULL,
  mandal      TEXT NOT NULL DEFAULT '',
  village     TEXT NOT NULL DEFAULT '',
  author_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS local_alerts_district_idx ON local_alerts (district, created_at DESC);

CREATE TABLE IF NOT EXISTS classifieds (
  id           TEXT PRIMARY KEY,
  title        TEXT NOT NULL,
  price        TEXT,
  category     TEXT NOT NULL DEFAULT 'general',
  description  TEXT NOT NULL,
  media_url    TEXT,
  media_urls   JSONB NOT NULL DEFAULT '[]'::jsonb,
  status       TEXT NOT NULL DEFAULT 'approved',
  state        TEXT NOT NULL,
  district     TEXT NOT NULL,
  mandal       TEXT NOT NULL DEFAULT '',
  village      TEXT NOT NULL DEFAULT '',
  posted_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS classifieds_district_idx ON classifieds (district, created_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL DEFAULT '',
  href        TEXT,
  kind        TEXT NOT NULL DEFAULT 'info',
  read_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications (user_id, created_at DESC);
