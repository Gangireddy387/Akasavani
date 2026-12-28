-- The super admin's UPI QR image that businesses scan to pay for ads.
ALTER TABLE ad_settings ADD COLUMN IF NOT EXISTS upi_qr_url TEXT NOT NULL DEFAULT '';
