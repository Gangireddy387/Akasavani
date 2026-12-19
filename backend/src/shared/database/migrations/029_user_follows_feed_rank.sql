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
