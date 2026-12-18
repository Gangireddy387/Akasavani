-- Poster Studio module (Phase 3)
-- Designs, versions, templates, assets, brand kits, favorites, shares, exports, AI jobs, usage

CREATE TABLE IF NOT EXISTS poster_categories (
  id          TEXT PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  group_key   TEXT NOT NULL DEFAULT 'general',
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS poster_templates (
  id              TEXT PRIMARY KEY,
  category_id     TEXT REFERENCES poster_categories(id) ON DELETE SET NULL,
  name            TEXT NOT NULL,
  description     TEXT NOT NULL DEFAULT '',
  preview_url     TEXT,
  width           INTEGER NOT NULL,
  height          INTEGER NOT NULL,
  dpi             INTEGER NOT NULL DEFAULT 72,
  document_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
  tags            JSONB NOT NULL DEFAULT '[]'::jsonb,
  language        TEXT NOT NULL DEFAULT 'en',
  license         TEXT NOT NULL DEFAULT 'original-akasavani',
  is_free         BOOLEAN NOT NULL DEFAULT TRUE,
  is_premium      BOOLEAN NOT NULL DEFAULT FALSE,
  popularity      INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS poster_templates_category_idx
  ON poster_templates (category_id);
CREATE INDEX IF NOT EXISTS poster_templates_popularity_idx
  ON poster_templates (popularity DESC, updated_at DESC);

CREATE TABLE IF NOT EXISTS poster_designs (
  id              TEXT PRIMARY KEY,
  owner_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title           TEXT NOT NULL DEFAULT 'Untitled design',
  status          TEXT NOT NULL DEFAULT 'draft',
  category_id     TEXT REFERENCES poster_categories(id) ON DELETE SET NULL,
  template_id     TEXT REFERENCES poster_templates(id) ON DELETE SET NULL,
  width           INTEGER NOT NULL,
  height          INTEGER NOT NULL,
  dpi             INTEGER NOT NULL DEFAULT 72,
  unit            TEXT NOT NULL DEFAULT 'px',
  document_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
  thumbnail_url   TEXT,
  is_favorite     BOOLEAN NOT NULL DEFAULT FALSE,
  schema_version  INTEGER NOT NULL DEFAULT 1,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at      TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS poster_designs_owner_updated_idx
  ON poster_designs (owner_id, updated_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS poster_designs_owner_trash_idx
  ON poster_designs (owner_id, deleted_at DESC)
  WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS poster_designs_owner_fav_idx
  ON poster_designs (owner_id, is_favorite)
  WHERE deleted_at IS NULL AND is_favorite = TRUE;
CREATE INDEX IF NOT EXISTS poster_designs_status_idx
  ON poster_designs (owner_id, status)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS poster_design_versions (
  id              TEXT PRIMARY KEY,
  design_id       TEXT NOT NULL REFERENCES poster_designs(id) ON DELETE CASCADE,
  version_number  INTEGER NOT NULL,
  document_json   JSONB NOT NULL,
  thumbnail_url   TEXT,
  note            TEXT NOT NULL DEFAULT '',
  created_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (design_id, version_number)
);

CREATE INDEX IF NOT EXISTS poster_design_versions_design_idx
  ON poster_design_versions (design_id, version_number DESC);

CREATE TABLE IF NOT EXISTS poster_assets (
  id              TEXT PRIMARY KEY,
  owner_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind            TEXT NOT NULL DEFAULT 'image',
  name            TEXT NOT NULL,
  file_url        TEXT NOT NULL,
  mime_type       TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes      INTEGER NOT NULL DEFAULT 0,
  width           INTEGER,
  height          INTEGER,
  tags            JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at      TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS poster_assets_owner_idx
  ON poster_assets (owner_id, updated_at DESC)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS poster_brand_kits (
  id                TEXT PRIMARY KEY,
  owner_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name              TEXT NOT NULL,
  brand_name        TEXT NOT NULL DEFAULT '',
  logo_url          TEXT,
  primary_colors    JSONB NOT NULL DEFAULT '[]'::jsonb,
  secondary_colors  JSONB NOT NULL DEFAULT '[]'::jsonb,
  fonts             JSONB NOT NULL DEFAULT '[]'::jsonb,
  contact_info      JSONB NOT NULL DEFAULT '{}'::jsonb,
  website           TEXT NOT NULL DEFAULT '',
  social_links      JSONB NOT NULL DEFAULT '{}'::jsonb,
  default_footer    TEXT NOT NULL DEFAULT '',
  guidelines        TEXT NOT NULL DEFAULT '',
  is_default        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS poster_brand_kits_owner_idx
  ON poster_brand_kits (owner_id, updated_at DESC)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS poster_favorites (
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type  TEXT NOT NULL,
  target_id    TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, target_type, target_id)
);

CREATE TABLE IF NOT EXISTS poster_shares (
  id              TEXT PRIMARY KEY,
  design_id       TEXT NOT NULL REFERENCES poster_designs(id) ON DELETE CASCADE,
  created_by      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash      TEXT NOT NULL UNIQUE,
  permission      TEXT NOT NULL DEFAULT 'read',
  expires_at      TIMESTAMPTZ,
  revoked_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS poster_shares_design_idx
  ON poster_shares (design_id)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS poster_exports (
  id              TEXT PRIMARY KEY,
  design_id       TEXT NOT NULL REFERENCES poster_designs(id) ON DELETE CASCADE,
  owner_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  format          TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending',
  quality         TEXT NOT NULL DEFAULT 'standard',
  width           INTEGER,
  height          INTEGER,
  dpi             INTEGER,
  file_url        TEXT,
  error_message   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS poster_exports_owner_idx
  ON poster_exports (owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS poster_ai_jobs (
  id              TEXT PRIMARY KEY,
  owner_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  design_id       TEXT REFERENCES poster_designs(id) ON DELETE SET NULL,
  status          TEXT NOT NULL DEFAULT 'queued',
  input_json      JSONB NOT NULL DEFAULT '{}'::jsonb,
  result_json     JSONB,
  error_message   TEXT,
  provider        TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at    TIMESTAMPTZ,
  cancelled_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS poster_ai_jobs_owner_idx
  ON poster_ai_jobs (owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS poster_usage (
  id              TEXT PRIMARY KEY,
  owner_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind            TEXT NOT NULL,
  units           INTEGER NOT NULL DEFAULT 1,
  meta_json       JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS poster_usage_owner_idx
  ON poster_usage (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS poster_usage_kind_idx
  ON poster_usage (kind, created_at DESC);

-- Seed categories (idempotent)
INSERT INTO poster_categories (id, slug, name, group_key, sort_order) VALUES
  ('pcat_biz_ads', 'business-ads', 'Business advertisements', 'business', 10),
  ('pcat_biz_promo', 'product-promotions', 'Product promotions', 'business', 20),
  ('pcat_biz_shop', 'new-shop-opening', 'New shop opening', 'business', 30),
  ('pcat_biz_offers', 'offers-discounts', 'Offers and discounts', 'business', 40),
  ('pcat_biz_restaurant', 'restaurant', 'Restaurant promotions', 'business', 50),
  ('pcat_biz_realestate', 'real-estate', 'Real estate', 'business', 60),
  ('pcat_biz_edu', 'education', 'Educational institutions', 'business', 70),
  ('pcat_biz_recruit', 'recruitment', 'Recruitment', 'business', 80),
  ('pcat_biz_corp', 'corporate', 'Corporate announcements', 'business', 90),
  ('pcat_pub_aware', 'public-awareness', 'Public awareness', 'political', 110),
  ('pcat_pub_civic', 'civic-announcements', 'Civic announcements', 'political', 120),
  ('pcat_pub_meeting', 'community-meetings', 'Community meeting invitations', 'political', 130),
  ('pcat_pub_psa', 'public-service', 'Public service announcements', 'political', 140),
  ('pcat_pub_election', 'election-info', 'Election information', 'political', 150),
  ('pcat_pub_candidate', 'candidate-intro', 'Candidate introduction', 'political', 160),
  ('pcat_pub_event', 'public-events', 'Event announcements', 'political', 170),
  ('pcat_fest_sankranti', 'sankranti', 'Sankranti', 'festivals', 210),
  ('pcat_fest_ugadi', 'ugadi', 'Ugadi', 'festivals', 220),
  ('pcat_fest_diwali', 'diwali', 'Diwali', 'festivals', 230),
  ('pcat_fest_dasara', 'dasara', 'Dasara', 'festivals', 240),
  ('pcat_fest_christmas', 'christmas', 'Christmas', 'festivals', 250),
  ('pcat_fest_eid', 'eid', 'Eid', 'festivals', 260),
  ('pcat_fest_independence', 'independence-day', 'Independence Day', 'festivals', 270),
  ('pcat_fest_republic', 'republic-day', 'Republic Day', 'festivals', 280),
  ('pcat_pers_birthday', 'birthday', 'Birthday', 'personal', 310),
  ('pcat_pers_wedding', 'wedding', 'Wedding', 'personal', 320),
  ('pcat_pers_anniversary', 'anniversary', 'Anniversary', 'personal', 330),
  ('pcat_pers_congrats', 'congratulations', 'Congratulations', 'personal', 340),
  ('pcat_pers_condolences', 'condolences', 'Condolences', 'personal', 350),
  ('pcat_pers_invite', 'invitations', 'Invitations', 'personal', 360),
  ('pcat_social_ig', 'instagram', 'Instagram', 'social', 410),
  ('pcat_social_fb', 'facebook', 'Facebook', 'social', 420),
  ('pcat_social_yt', 'youtube', 'YouTube', 'social', 430),
  ('pcat_social_wa', 'whatsapp', 'WhatsApp', 'social', 440),
  ('pcat_social_li', 'linkedin', 'LinkedIn', 'social', 450)
ON CONFLICT (id) DO NOTHING;
