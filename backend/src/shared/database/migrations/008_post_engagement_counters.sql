-- Denormalized engagement counters — feed reads avoid COUNT(*) on likes/comments.
-- Like/view writes bump these without invalidating the district feed cache.

ALTER TABLE posts
  ADD COLUMN IF NOT EXISTS like_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE posts
  ADD COLUMN IF NOT EXISTS comment_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE posts
  ADD COLUMN IF NOT EXISTS view_count INTEGER NOT NULL DEFAULT 0;

UPDATE posts p
SET like_count = COALESCE((
  SELECT COUNT(*)::int FROM post_likes pl WHERE pl.post_id = p.id
), 0);

UPDATE posts p
SET comment_count = COALESCE((
  SELECT COUNT(*)::int FROM post_comments pc WHERE pc.post_id = p.id
), 0);
