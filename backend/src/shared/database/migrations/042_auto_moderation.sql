-- Automatic moderation: posts held for review carry the reason the filter gave.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS auto_flag TEXT;

CREATE INDEX IF NOT EXISTS idx_posts_auto_flag
  ON posts (created_at DESC)
  WHERE auto_flag IS NOT NULL;

-- Flood and duplicate checks look at one author's recent activity.
CREATE INDEX IF NOT EXISTS idx_posts_author_recent
  ON posts (author_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_post_comments_author_recent
  ON post_comments (author_id, created_at DESC);
