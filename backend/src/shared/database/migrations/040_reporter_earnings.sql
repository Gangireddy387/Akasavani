-- Reporter pay: a fixed amount per approved story plus a one-time views bonus.
-- Amounts are stored in paise. Publishing stays instant; review only decides payment.

CREATE TABLE IF NOT EXISTS payout_settings (
  id                    SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  story_paise           INTEGER NOT NULL DEFAULT 5000 CHECK (story_paise >= 0),
  views_bonus_threshold INTEGER NOT NULL DEFAULT 1000 CHECK (views_bonus_threshold > 0),
  views_bonus_paise     INTEGER NOT NULL DEFAULT 5000 CHECK (views_bonus_paise >= 0),
  min_payout_paise      INTEGER NOT NULL DEFAULT 10000 CHECK (min_payout_paise >= 0),
  updated_by            TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO payout_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS reporter_payouts (
  id           TEXT PRIMARY KEY,
  reporter_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  upi_vpa      TEXT,
  reference    TEXT NOT NULL,
  note         TEXT,
  paid_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
  paid_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS reporter_payouts_reporter_idx ON reporter_payouts (reporter_id, paid_at DESC);
CREATE INDEX IF NOT EXISTS reporter_payouts_paid_idx ON reporter_payouts (paid_at DESC);

CREATE TABLE IF NOT EXISTS reporter_earnings (
  id           TEXT PRIMARY KEY,
  reporter_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id      TEXT REFERENCES posts(id) ON DELETE SET NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('story', 'views_bonus')),
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'paid')),
  district     TEXT,
  post_title   TEXT,
  note         TEXT,
  reviewed_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at  TIMESTAMPTZ,
  payout_id    TEXT REFERENCES reporter_payouts(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS reporter_earnings_post_kind_uniq
  ON reporter_earnings (post_id, kind)
  WHERE post_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS reporter_earnings_reporter_idx ON reporter_earnings (reporter_id, created_at DESC);
CREATE INDEX IF NOT EXISTS reporter_earnings_status_idx ON reporter_earnings (status, created_at);
