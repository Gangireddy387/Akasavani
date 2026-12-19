CREATE TABLE IF NOT EXISTS job_applications (
  id          TEXT PRIMARY KEY,
  job_id      TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note        TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (job_id, user_id)
);

CREATE INDEX IF NOT EXISTS job_applications_job_idx
  ON job_applications (job_id, created_at DESC);

CREATE INDEX IF NOT EXISTS job_applications_user_idx
  ON job_applications (user_id, created_at DESC);
