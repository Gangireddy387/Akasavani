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
  /**
   * Number of reverse-proxy hops to trust for client IPs (rate limits, logs).
   * Production defaults to 1. Set TRUST_PROXY=0 to disable, or a hop count.
   */
  trustProxy: (() => {
    const raw = (process.env.TRUST_PROXY || "").trim().toLowerCase();
    if (raw === "false" || raw === "0" || raw === "off") return 0;
    if (raw === "true" || raw === "on") return 1;
    if (raw) {
      const hops = Number(raw);
      if (Number.isFinite(hops) && hops >= 0) return Math.floor(hops);
    }
    return isProd ? 1 : 0;
  })(),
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

  /** Upload processing: photo recompression, video transcoding, object storage. */
  media: {
    /** Longest edge for feed photos after recompression */
    imageMaxPx: Math.max(640, Number(process.env.MEDIA_IMAGE_MAX_PX) || 1600),
    imageQuality: Math.min(95, Math.max(40, Number(process.env.MEDIA_IMAGE_QUALITY) || 80)),
    /** Longest edge of the data-saver variant served for ?size=sm */
    smallMaxPx: Math.max(240, Number(process.env.MEDIA_SMALL_MAX_PX) || 640),
    /** Set MEDIA_VIDEO_TRANSCODE=false to keep uploaded videos untouched */
    videoTranscode: (process.env.MEDIA_VIDEO_TRANSCODE || "true").trim().toLowerCase() !== "false",
    /** Longest edge for transcoded videos (720p = 1280) */
    videoMaxPx: Math.max(480, Number(process.env.MEDIA_VIDEO_MAX_PX) || 1280),
    videoCrf: Math.min(35, Math.max(18, Number(process.env.MEDIA_VIDEO_CRF) || 28)),
    /** Explicit ffmpeg binary; otherwise ffmpeg-static, then ffmpeg on PATH */
    ffmpegPath: (process.env.FFMPEG_PATH || "").trim(),
  },

  /**
   * S3-compatible object storage for feed media (AWS S3, Cloudflare R2, MinIO).
   * Objects are written as uploads/<file>; /uploads/<file> redirects to
   * S3_PUBLIC_BASE_URL once the local copy is gone. Chat attachments stay local.
   */
  s3: {
    bucket: (process.env.S3_BUCKET || "").trim(),
    region: (process.env.S3_REGION || "auto").trim(),
    /** R2: https://<account>.r2.cloudflarestorage.com · MinIO: http://host:9000 */
    endpoint: (process.env.S3_ENDPOINT || "").trim(),
    accessKeyId: (process.env.S3_ACCESS_KEY_ID || "").trim(),
    secretAccessKey: (process.env.S3_SECRET_ACCESS_KEY || "").trim(),
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
    /** Public (CDN) origin that serves the bucket, no trailing slash */
    publicBaseUrl: (process.env.S3_PUBLIC_BASE_URL || "").trim().replace(/\/$/, ""),
    /** Keep the server copy after upload (default false: save disk) */
    keepLocal: process.env.S3_KEEP_LOCAL === "true",
    get configured() {
      return Boolean(
        this.bucket && this.accessKeyId && this.secretAccessKey && this.publicBaseUrl,
      );
    },
  },

  // WebRTC TURN (needed for many mobile / CGNAT networks)
  turn: {
    urls: turnUrls,
    username: process.env.TURN_USERNAME || "",
    credential: process.env.TURN_CREDENTIAL || "",
    /** coturn static-auth-secret; preferred over a shared username/password */
    secret: (process.env.TURN_SECRET || "").trim(),
    ttlSec: Math.max(300, Number(process.env.TURN_TTL_SEC) || 3600),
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
  /**
   * Optional SMS webhook for phone OTP. POST JSON { phone, code, text }.
   * When unset, local servers print the code; production refuses to send.
   */
  sms: {
    webhookUrl: (process.env.SMS_WEBHOOK_URL || "").trim(),
    webhookAuth: (process.env.SMS_WEBHOOK_AUTH || "").trim(),
  },

  /** Web Push VAPID keys. Generate with: npx web-push generate-vapid-keys */
  vapid: {
    publicKey: (process.env.VAPID_PUBLIC_KEY || "").trim(),
    privateKey: (process.env.VAPID_PRIVATE_KEY || "").trim(),
    subject: (process.env.VAPID_SUBJECT || "mailto:noreply@akasavani.local").trim(),
    get configured() {
      return Boolean(this.publicKey && this.privateKey);
    },
  },

  /**
   * Firebase Cloud Messaging for the Android app. Set FCM_SERVICE_ACCOUNT_JSON to the
   * service-account JSON (raw or base64), or FCM_SERVICE_ACCOUNT_FILE to its path.
   */
  fcm: {
    serviceAccountJson: (process.env.FCM_SERVICE_ACCOUNT_JSON || "").trim(),
    serviceAccountFile: (process.env.FCM_SERVICE_ACCOUNT_FILE || "").trim(),
    get configured() {
      return Boolean(this.serviceAccountJson || this.serviceAccountFile);
    },
  },

  /**
   * Daily mandi prices from Agmarknet via data.gov.in. Register for a free key at
   * https://data.gov.in (My Account → API key). Outside production the public sample
   * key is used, which only returns 10 rows per request.
   */
  mandi: {
    apiKey: (process.env.DATA_GOV_IN_API_KEY || (isProd ? "" : "579b464db66ec23bdd000001cdd3946e44ce4aad7209ff7b23ac571b")).trim(),
    resourceId: (process.env.MANDI_RESOURCE_ID || "9ef84268-d588-465a-a308-a864a43d0070").trim(),
    cacheTtlSec: Math.max(300, Number(process.env.MANDI_CACHE_TTL_SEC) || 60 * 60),
  },
  weatherCacheTtlSec: Math.max(300, Number(process.env.WEATHER_CACHE_TTL_SEC) || 30 * 60),

  redisUrl: (process.env.REDIS_URL || "").trim(),
  sentryDsn: (process.env.SENTRY_DSN || "").trim(),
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
