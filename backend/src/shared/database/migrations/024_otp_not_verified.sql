-- Email/phone OTP used to set users.verified. Keep admin locks and high-trust badges.
UPDATE users
SET verified = false
WHERE verified = true
  AND COALESCE(verified_locked, false) = false
  AND COALESCE(trust_score, 0) < 70
  AND role NOT IN ('admin', 'super_admin');
