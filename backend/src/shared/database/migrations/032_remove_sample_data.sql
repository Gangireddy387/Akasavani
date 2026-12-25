-- Remove the per-user sample / tour pack and its columns.

DELETE FROM posts
 WHERE is_sample = TRUE
    OR circle_id IN (SELECT id FROM circles WHERE is_sample = TRUE);

DELETE FROM jobs WHERE is_sample = TRUE;
DELETE FROM events WHERE is_sample = TRUE;
DELETE FROM civic_reports WHERE is_sample = TRUE;
DELETE FROM local_alerts WHERE is_sample = TRUE;
DELETE FROM classifieds WHERE is_sample = TRUE;

DELETE FROM user_circles
 WHERE circle_id IN (SELECT id FROM circles WHERE is_sample = TRUE);

DELETE FROM circles WHERE is_sample = TRUE;

DROP INDEX IF EXISTS posts_sample_author_idx;
DROP INDEX IF EXISTS jobs_sample_posted_idx;
DROP INDEX IF EXISTS events_sample_org_idx;
DROP INDEX IF EXISTS civic_sample_user_idx;
DROP INDEX IF EXISTS circles_sample_owner_idx;

ALTER TABLE posts DROP COLUMN IF EXISTS is_sample;
ALTER TABLE jobs DROP COLUMN IF EXISTS is_sample;
ALTER TABLE events DROP COLUMN IF EXISTS is_sample;
ALTER TABLE civic_reports DROP COLUMN IF EXISTS is_sample;
ALTER TABLE local_alerts DROP COLUMN IF EXISTS is_sample;
ALTER TABLE classifieds DROP COLUMN IF EXISTS is_sample;
ALTER TABLE circles DROP COLUMN IF EXISTS sample_owner_id;
ALTER TABLE circles DROP COLUMN IF EXISTS is_sample;

ALTER TABLE users DROP COLUMN IF EXISTS sample_data_active;
ALTER TABLE users DROP COLUMN IF EXISTS sample_data_cleared;
