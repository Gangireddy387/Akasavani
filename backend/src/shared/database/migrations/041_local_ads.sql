-- Self-serve local business ads: the business pays by UPI, a super admin checks the
-- payment and approves, then the ad runs in its district for the booked days.

CREATE TABLE IF NOT EXISTS ad_settings (
  id                  SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  price_per_day_paise INTEGER NOT NULL DEFAULT 5000 CHECK (price_per_day_paise >= 0),
  upi_vpa             TEXT NOT NULL DEFAULT '',
  upi_name            TEXT NOT NULL DEFAULT 'Akasavani',
  updated_by          TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO ad_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS local_ads (
  id             TEXT PRIMARY KEY,
  advertiser_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  business_name  TEXT NOT NULL,
  headline       TEXT NOT NULL,
  body           TEXT NOT NULL DEFAULT '',
  image_url      TEXT,
  cta_kind       TEXT NOT NULL DEFAULT 'none' CHECK (cta_kind IN ('call', 'whatsapp', 'link', 'none')),
  cta_value      TEXT,
  state          TEXT,
  district       TEXT NOT NULL,
  days           INTEGER NOT NULL CHECK (days BETWEEN 1 AND 90),
  amount_paise   INTEGER NOT NULL CHECK (amount_paise >= 0),
  payment_ref    TEXT,
  status         TEXT NOT NULL DEFAULT 'awaiting_payment'
                 CHECK (status IN ('awaiting_payment', 'pending_review', 'active', 'rejected', 'cancelled')),
  review_note    TEXT,
  reviewed_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at    TIMESTAMPTZ,
  starts_at      TIMESTAMPTZ,
  ends_at        TIMESTAMPTZ,
  impressions    INTEGER NOT NULL DEFAULT 0,
  clicks         INTEGER NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS local_ads_serving_idx
  ON local_ads (lower(btrim(district)), ends_at)
  WHERE status = 'active';
CREATE INDEX IF NOT EXISTS local_ads_status_idx ON local_ads (status, created_at);
CREATE INDEX IF NOT EXISTS local_ads_advertiser_idx ON local_ads (advertiser_id, created_at DESC);
