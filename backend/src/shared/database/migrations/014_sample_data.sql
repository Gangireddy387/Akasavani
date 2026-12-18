-- Per-user sample / tour content (visible only to that user in list APIs)

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS sample_data_active BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS sample_data_cleared BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE posts
  ADD COLUMN IF NOT EXISTS is_sample BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE jobs
  ADD COLUMN IF NOT EXISTS is_sample BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE events
  ADD COLUMN IF NOT EXISTS is_sample BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE civic_reports
  ADD COLUMN IF NOT EXISTS is_sample BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE local_alerts
  ADD COLUMN IF NOT EXISTS is_sample BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE classifieds
  ADD COLUMN IF NOT EXISTS is_sample BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE circles
  ADD COLUMN IF NOT EXISTS is_sample BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE circles
  ADD COLUMN IF NOT EXISTS sample_owner_id TEXT REFERENCES users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS posts_sample_author_idx
  ON posts (author_id)
  WHERE is_sample = TRUE;

CREATE INDEX IF NOT EXISTS jobs_sample_posted_idx
  ON jobs (posted_by)
  WHERE is_sample = TRUE;

CREATE INDEX IF NOT EXISTS events_sample_org_idx
  ON events (organizer_id)
  WHERE is_sample = TRUE;

CREATE INDEX IF NOT EXISTS civic_sample_user_idx
  ON civic_reports (user_id)
  WHERE is_sample = TRUE;

CREATE INDEX IF NOT EXISTS circles_sample_owner_idx
  ON circles (sample_owner_id)
  WHERE is_sample = TRUE;
