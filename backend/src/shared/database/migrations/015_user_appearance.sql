-- Per-account app appearance (not shared across users on one device)

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS appearance TEXT NOT NULL DEFAULT 'coastal';

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS color_scheme TEXT NOT NULL DEFAULT 'light';

-- Best-effort backfill from existing chat wallpaper preference
UPDATE users
SET appearance = CASE lower(COALESCE(chat_theme, ''))
  WHEN 'leaf' THEN 'leaf'
  WHEN 'classic' THEN 'classic'
  WHEN 'ocean' THEN 'ocean'
  WHEN 'dusk' THEN 'dusk'
  WHEN 'warm' THEN 'warm'
  WHEN 'night' THEN 'night'
  WHEN 'default' THEN 'leaf'
  ELSE appearance
END
WHERE appearance = 'coastal';

UPDATE users
SET color_scheme = 'dark'
WHERE lower(COALESCE(appearance, '')) = 'night'
   OR lower(COALESCE(chat_theme, '')) = 'night';
