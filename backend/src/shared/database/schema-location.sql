-- Location tracking for login / appreciate / report

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS last_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS last_lng DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS last_location_label TEXT,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

ALTER TABLE post_likes
  ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS location_label TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

CREATE TABLE IF NOT EXISTS post_reports (
  id              TEXT PRIMARY KEY,
  post_id         TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lat             DOUBLE PRECISION,
  lng             DOUBLE PRECISION,
  location_label  TEXT,
  reason          TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (post_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_post_likes_post ON post_likes(post_id);
CREATE INDEX IF NOT EXISTS idx_post_reports_post ON post_reports(post_id);

ALTER TABLE posts
  ADD COLUMN IF NOT EXISTS hidden BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE posts
  ADD COLUMN IF NOT EXISTS live_ended BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_posts_hidden ON posts(hidden);

ALTER TABLE events
  ADD COLUMN IF NOT EXISTS media_url TEXT;

ALTER TABLE events
  ADD COLUMN IF NOT EXISTS media_urls JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE civic_reports
  ADD COLUMN IF NOT EXISTS media_url TEXT;

ALTER TABLE civic_reports
  ADD COLUMN IF NOT EXISTS media_urls JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE jobs
  ADD COLUMN IF NOT EXISTS media_url TEXT;

ALTER TABLE jobs
  ADD COLUMN IF NOT EXISTS media_urls JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Existing rows inherit approved; new posts default to pending after alter
ALTER TABLE jobs
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'approved';

ALTER TABLE jobs
  ALTER COLUMN status SET DEFAULT 'pending';

ALTER TABLE jobs
  ADD COLUMN IF NOT EXISTS reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE jobs
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);

-- Unified Live + Press meet schedule (politicians request ≥5 min ahead; admin approves)
CREATE TABLE IF NOT EXISTS live_sessions (
  id              TEXT PRIMARY KEY,
  host_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind            TEXT NOT NULL,
  title           TEXT NOT NULL,
  description     TEXT NOT NULL DEFAULT '',
  scheduled_at    TIMESTAMPTZ NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending',
  media_url       TEXT,
  post_id         TEXT REFERENCES posts(id) ON DELETE SET NULL,
  state           TEXT NOT NULL,
  district        TEXT NOT NULL,
  mandal          TEXT NOT NULL DEFAULT '',
  village         TEXT NOT NULL DEFAULT '',
  reviewed_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at     TIMESTAMPTZ,
  review_note     TEXT,
  started_at      TIMESTAMPTZ,
  ended_at        TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_live_sessions_status ON live_sessions(status);
CREATE INDEX IF NOT EXISTS idx_live_sessions_host ON live_sessions(host_id);
CREATE INDEX IF NOT EXISTS idx_live_sessions_scheduled ON live_sessions(scheduled_at DESC);
CREATE INDEX IF NOT EXISTS idx_live_sessions_district ON live_sessions(district);

-- Viewers can request to join an on-air live post
CREATE TABLE IF NOT EXISTS live_join_requests (
  id              TEXT PRIMARY KEY,
  post_id         TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  requester_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  host_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status          TEXT NOT NULL DEFAULT 'pending',
  note            TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at     TIMESTAMPTZ,
  UNIQUE (post_id, requester_id)
);

CREATE INDEX IF NOT EXISTS idx_live_join_post ON live_join_requests(post_id);
CREATE INDEX IF NOT EXISTS idx_live_join_host ON live_join_requests(host_id, status);
