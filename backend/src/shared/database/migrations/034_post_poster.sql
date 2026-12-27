-- Cover frame chosen for video posts and live replays.

ALTER TABLE posts
  ADD COLUMN IF NOT EXISTS poster_url TEXT;
