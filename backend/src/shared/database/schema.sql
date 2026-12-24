-- Akasavani PostgreSQL schema
-- Database name comes from DB_NAME in .env (default: akasavani)

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  phone         TEXT DEFAULT '',
  password_hash TEXT NOT NULL,
  avatar        TEXT,
  bio           TEXT,
  state         TEXT NOT NULL,
  district      TEXT NOT NULL,
  mandal        TEXT NOT NULL DEFAULT '',
  village       TEXT NOT NULL DEFAULT '',
  language      TEXT NOT NULL DEFAULT 'en',
  verified      BOOLEAN NOT NULL DEFAULT FALSE,
  trust_score   INTEGER NOT NULL DEFAULT 0,
  verified_locked BOOLEAN NOT NULL DEFAULT FALSE,
  banned        BOOLEAN NOT NULL DEFAULT FALSE,
  banned_reason TEXT,
  banned_at     TIMESTAMPTZ,
  role          TEXT NOT NULL DEFAULT 'citizen',
  requested_role       TEXT,
  role_status          TEXT NOT NULL DEFAULT 'none',
  onboarding_done      BOOLEAN NOT NULL DEFAULT FALSE,
  sample_data_active   BOOLEAN NOT NULL DEFAULT FALSE,
  sample_data_cleared  BOOLEAN NOT NULL DEFAULT FALSE,
  appearance           TEXT NOT NULL DEFAULT 'coastal',
  color_scheme         TEXT NOT NULL DEFAULT 'light',
  chat_theme           TEXT NOT NULL DEFAULT 'leaf',
  chat_people_scope    TEXT NOT NULL DEFAULT 'village',
  chat_message_privacy TEXT NOT NULL DEFAULT 'everyone',
  chat_read_receipts   BOOLEAN NOT NULL DEFAULT TRUE,
  chat_show_about      BOOLEAN NOT NULL DEFAULT TRUE,
  chat_show_photo      BOOLEAN NOT NULL DEFAULT TRUE,
  chat_ringtone        TEXT NOT NULL DEFAULT 'classic',
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS removed_accounts (
  email TEXT PRIMARY KEY,
  phone TEXT NOT NULL DEFAULT '',
  removed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_otps (
  email       TEXT PRIMARY KEY,
  code_hash   TEXT NOT NULL,
  purpose     TEXT NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS phone_otps (
  phone       TEXT PRIMARY KEY,
  code_hash   TEXT NOT NULL,
  purpose     TEXT NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS chat_theme TEXT NOT NULL DEFAULT 'leaf';
ALTER TABLE users ADD COLUMN IF NOT EXISTS chat_people_scope TEXT NOT NULL DEFAULT 'village';
ALTER TABLE users ADD COLUMN IF NOT EXISTS chat_message_privacy TEXT NOT NULL DEFAULT 'everyone';
ALTER TABLE users ADD COLUMN IF NOT EXISTS chat_read_receipts BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS chat_show_about BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS chat_show_photo BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS chat_ringtone TEXT NOT NULL DEFAULT 'classic';

CREATE TABLE IF NOT EXISTS circles (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  category      TEXT NOT NULL,
  cover_url     TEXT,
  member_count  INTEGER NOT NULL DEFAULT 0,
  verified      BOOLEAN NOT NULL DEFAULT FALSE,
  hidden        BOOLEAN NOT NULL DEFAULT FALSE,
  region        TEXT NOT NULL DEFAULT '',
  owner_id      TEXT REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS user_circles (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  circle_id  TEXT NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, circle_id)
);

CREATE TABLE IF NOT EXISTS posts (
  id              TEXT PRIMARY KEY,
  author_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  circle_id       TEXT REFERENCES circles(id) ON DELETE SET NULL,
  type            TEXT NOT NULL DEFAULT 'general',
  title           TEXT NOT NULL,
  body            TEXT NOT NULL,
  media_url       TEXT,
  media_urls      JSONB NOT NULL DEFAULT '[]'::jsonb,
  state           TEXT NOT NULL,
  district        TEXT NOT NULL,
  mandal          TEXT NOT NULL DEFAULT '',
  village         TEXT NOT NULL DEFAULT '',
  language        TEXT NOT NULL DEFAULT 'en',
  report_count    INTEGER NOT NULL DEFAULT 0,
  like_count      INTEGER NOT NULL DEFAULT 0,
  comment_count   INTEGER NOT NULL DEFAULT 0,
  view_count      INTEGER NOT NULL DEFAULT 0,
  verified_local  BOOLEAN NOT NULL DEFAULT FALSE,
  hidden          BOOLEAN NOT NULL DEFAULT FALSE,
  live_ended      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS post_likes (
  post_id  TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS post_comments (
  id          TEXT PRIMARY KEY,
  post_id     TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS jobs (
  id           TEXT PRIMARY KEY,
  title        TEXT NOT NULL,
  company      TEXT NOT NULL,
  salary       TEXT,
  description  TEXT NOT NULL,
  media_url    TEXT,
  media_urls   JSONB NOT NULL DEFAULT '[]'::jsonb,
  status       TEXT NOT NULL DEFAULT 'pending',
  state        TEXT NOT NULL,
  district     TEXT NOT NULL,
  mandal       TEXT NOT NULL DEFAULT '',
  village      TEXT NOT NULL DEFAULT '',
  posted_by    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reviewed_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS job_applications (
  id          TEXT PRIMARY KEY,
  job_id      TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note        TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (job_id, user_id)
);

CREATE TABLE IF NOT EXISTS events (
  id            TEXT PRIMARY KEY,
  title         TEXT NOT NULL,
  description   TEXT NOT NULL,
  venue         TEXT NOT NULL,
  starts_at     TIMESTAMPTZ NOT NULL,
  ends_at       TIMESTAMPTZ,
  media_url     TEXT,
  media_urls    JSONB NOT NULL DEFAULT '[]'::jsonb,
  state         TEXT NOT NULL,
  district      TEXT NOT NULL,
  mandal        TEXT NOT NULL DEFAULT '',
  village       TEXT NOT NULL DEFAULT '',
  organizer_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS civic_reports (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category     TEXT NOT NULL,
  title        TEXT NOT NULL,
  description  TEXT NOT NULL,
  media_url    TEXT,
  media_urls   JSONB NOT NULL DEFAULT '[]'::jsonb,
  state        TEXT NOT NULL,
  district     TEXT NOT NULL,
  mandal       TEXT NOT NULL DEFAULT '',
  village      TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'open',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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

CREATE TABLE IF NOT EXISTS conversations (
  id          TEXT PRIMARY KEY,
  type        TEXT NOT NULL DEFAULT 'direct',
  title       TEXT,
  created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS conversation_members (
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_read_at    TIMESTAMPTZ,
  cleared_at      TIMESTAMPTZ,
  PRIMARY KEY (conversation_id, user_id)
);

ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS cleared_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS messages (
  id               TEXT PRIMARY KEY,
  conversation_id  TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body             TEXT NOT NULL DEFAULT '',
  attachment_url   TEXT,
  attachment_name  TEXT,
  attachment_kind  TEXT,
  attachment_mime  TEXT,
  deleted_for_everyone BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at       TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS message_hides (
  message_id  TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hidden_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (message_id, user_id)
);

CREATE TABLE IF NOT EXISTS chat_requests (
  id            TEXT PRIMARY KEY,
  from_user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note          TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'pending',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at   TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_requests_pending_pair
  ON chat_requests (from_user_id, to_user_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_chat_requests_to_pending
  ON chat_requests (to_user_id, created_at DESC)
  WHERE status = 'pending';

ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_url TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_name TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_kind TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_mime TEXT;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS deleted_for_everyone BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS view_once BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS message_views (
  message_id  TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewed_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (message_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_message_hides_user ON message_hides(user_id);
CREATE INDEX IF NOT EXISTS idx_message_views_message ON message_views(message_id);

CREATE INDEX IF NOT EXISTS idx_posts_district ON posts(district);
CREATE INDEX IF NOT EXISTS idx_jobs_district ON jobs(district);
CREATE INDEX IF NOT EXISTS idx_events_district ON events(district);
CREATE INDEX IF NOT EXISTS idx_civic_district ON civic_reports(district);
CREATE INDEX IF NOT EXISTS idx_live_sessions_status ON live_sessions(status);
CREATE INDEX IF NOT EXISTS idx_live_sessions_host ON live_sessions(host_id);
CREATE INDEX IF NOT EXISTS idx_live_sessions_scheduled ON live_sessions(scheduled_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversation_members_user ON conversation_members(user_id);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);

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

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint    TEXT NOT NULL UNIQUE,
  p256dh      TEXT NOT NULL,
  auth        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON push_subscriptions (user_id);

-- Same as migration 006; needed here first so a new database can be set up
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

ALTER TABLE local_alerts ADD COLUMN IF NOT EXISTS hidden BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS message_reports (
  id          TEXT PRIMARY KEY,
  message_id  TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason      TEXT NOT NULL DEFAULT 'spam',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (message_id, user_id)
);

CREATE INDEX IF NOT EXISTS message_reports_created_idx
  ON message_reports (created_at DESC);

CREATE TABLE IF NOT EXISTS admin_mfa_challenges (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS admin_mfa_challenges_user_idx
  ON admin_mfa_challenges (user_id);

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

ALTER TABLE events ADD COLUMN IF NOT EXISTS hidden BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS event_rsvps (
  event_id    TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status      TEXT NOT NULL CHECK (status IN ('going', 'maybe')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (event_id, user_id)
);

CREATE INDEX IF NOT EXISTS event_rsvps_event_idx ON event_rsvps (event_id, status);

CREATE TABLE IF NOT EXISTS event_reports (
  id          TEXT PRIMARY KEY,
  event_id    TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason      TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (event_id, user_id)
);

CREATE INDEX IF NOT EXISTS event_reports_event_idx
  ON event_reports (event_id, created_at DESC);

CREATE TABLE IF NOT EXISTS user_follows (
  follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (follower_id, followee_id),
  CHECK (follower_id <> followee_id)
);

CREATE INDEX IF NOT EXISTS user_follows_followee_idx
  ON user_follows (followee_id, created_at DESC);

CREATE TABLE IF NOT EXISTS post_views (
  post_id   TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);

CREATE INDEX IF NOT EXISTS post_views_user_idx
  ON post_views (user_id, viewed_at DESC);

CREATE INDEX IF NOT EXISTS idx_posts_fts_simple
  ON posts USING GIN (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(body, ''))
  );
