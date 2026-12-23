-- Press details reporters give for review. Kept out of the users table so they
-- never travel with ordinary profile data. id_photo is a private file name.
CREATE TABLE IF NOT EXISTS press_profiles (
  user_id          TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  organisation     TEXT NOT NULL DEFAULT '',
  designation      TEXT NOT NULL DEFAULT '',
  press_id         TEXT NOT NULL DEFAULT '',
  coverage_area    TEXT NOT NULL DEFAULT '',
  experience_years INTEGER CHECK (experience_years BETWEEN 0 AND 70),
  id_photo         TEXT,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
