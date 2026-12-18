-- Multi-photo support on feed posts (parity with jobs/events/civic)
ALTER TABLE posts
  ADD COLUMN IF NOT EXISTS media_urls JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE posts
SET media_urls = jsonb_build_array(media_url)
WHERE media_url IS NOT NULL
  AND media_url <> ''
  AND (media_urls IS NULL OR media_urls = '[]'::jsonb);
