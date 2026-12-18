import "dotenv/config";

const corsRaw =
  process.env.CORS_ORIGIN ||
  "http://localhost:3000,http://localhost:3001";

const nodeEnv = process.env.NODE_ENV || "development";
const isProd = nodeEnv === "production";

const jwtSecret = process.env.JWT_SECRET || "";
if (isProd) {
  if (!jwtSecret || jwtSecret === "akasavani-dev-secret" || jwtSecret.length < 32) {
    throw new Error(
      "JWT_SECRET must be set to a strong value (32+ chars) in production",
    );
  }
}

const turnUrls = (process.env.TURN_URLS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

export const env = {
  // Server
  port: Number(process.env.PORT) || 5000,
  nodeEnv,
  isProd,
  jwtSecret: jwtSecret || "akasavani-dev-secret-change-me",
  /** Short-lived access JWT (Authorization bearer) */
  jwtAccessExpiresIn:
    process.env.JWT_ACCESS_EXPIRES_IN ||
    process.env.JWT_EXPIRES_IN ||
    (isProd ? "15m" : "2h"),
  /** Long-lived refresh JWT */
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "30d",
  /** @deprecated Alias for jwtAccessExpiresIn */
  get jwtExpiresIn() {
    return this.jwtAccessExpiresIn;
  },
  /** One origin or comma-separated list (e.g. 3000 + 3001 when Next picks another port) */
  corsOrigins: corsRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  /** In production, block requests with no Origin unless explicitly allowed */
  corsAllowNoOrigin: process.env.CORS_ALLOW_NO_ORIGIN === "true" || !isProd,
  /** Protect /uploads with HMAC query signatures in production */
  protectUploads: process.env.PROTECT_UPLOADS === "true" || isProd,
  mediaUrlTtlSec: Number(process.env.MEDIA_URL_TTL_SEC) || 60 * 60 * 24,
  /**
   * Optional CDN / object-store public origin for media (no trailing slash).
   * Example: https://cdn.akasavani.com or https://xxx.cloudfront.net
   * DB still stores /uploads/… — API responses rewrite to this base.
   */
  cdnBaseUrl: (process.env.CDN_BASE_URL || process.env.MEDIA_CDN_URL || "")
    .trim()
    .replace(/\/$/, ""),

  // WebRTC TURN (optional — improves call/live connectivity behind strict NATs)
  turn: {
    urls: turnUrls,
    username: process.env.TURN_USERNAME || "",
    credential: process.env.TURN_CREDENTIAL || "",
  },

  // Database — change DB_NAME later for prod (e.g. akasavani-prod)
  db: {
    name: process.env.DB_NAME || "akasavani",
    user: process.env.DB_USER || "postgres",
    password: process.env.DB_PASSWORD || "root",
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT) || 5432,
  },

  // SendGrid (email login OTP + welcome mail)
  sendgrid: {
    apiKey: (process.env.SENDGRID_API_KEY || "").trim(),
    fromEmail: (process.env.SENDGRID_FROM_EMAIL || "").trim(),
    fromName: (process.env.SENDGRID_FROM_NAME || "Akasavani").trim(),
    get configured() {
      return Boolean(this.apiKey && this.fromEmail);
    },
  },

  /**
   * Optional Redis for district feed page cache.
   * Example: redis://127.0.0.1:6379
   * When unset or unreachable, feed works without cache.
   */
  redisUrl: (process.env.REDIS_URL || "").trim(),
  /** Shared feed page TTL (seconds). Short = fresher likes; long = less DB. */
  feedCacheTtlSec: Math.max(5, Number(process.env.FEED_CACHE_TTL_SEC) || 30),
  /**
   * District jobs/alerts digest flush interval (seconds).
   * Urgent alerts still notify immediately; jobs + normal alerts batch.
   */
  digestIntervalSec: Math.max(60, Number(process.env.DIGEST_INTERVAL_SEC) || 900),
  /** Flush a district early once this many events are queued. */
  digestFlushAt: Math.max(2, Number(process.env.DIGEST_FLUSH_AT) || 5),
};
