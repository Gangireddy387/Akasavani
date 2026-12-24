# Akasavani

Hyperlocal social network for India — local news, circles, jobs, events, civic voice, and WhatsApp-style chat.

## Project structure

```
Akasavani/
├── frontend/          # Next.js 15 website — http://localhost:3000
│   └── src/modules/   # feed, chat, circles, jobs, events, civic, profile, admin, live
├── backend/           # Express + Postgres + Socket.IO — http://localhost:5000
│   └── src/modules/   # matching API modules + uploads/health
├── mobile/            # Android app for Play Store (keeps the website; see mobile/README.md)
├── STRUCTURE.md       # folder map
└── README.md
```

## Quick start

```bash
# Backend
cd backend
npm install
npm run db:setup   # creates DB_NAME=akasavani + schema + seed
npm run dev

# Frontend (new terminal)
cd frontend
npm install
npm run dev
```

- Frontend: http://localhost:3000  
- Backend readiness: `http://localhost:$PORT/api/health` (DB + uptime; default **5000**, often **5001** if taken — match `frontend/.env.local`)  
- Backend liveness: `http://localhost:$PORT/api/health/live` (process up + `uptimeSec`, no DB)  

### Database & API (backend/.env)

Copy `backend/.env.example`. Minimum:

```env
DB_NAME=akasavani
DB_USER=postgres
DB_PASSWORD=root
DB_HOST=localhost
DB_PORT=5432
PORT=5000
NODE_ENV=development
JWT_SECRET=change-me-to-a-long-random-secret-at-least-32-chars
CORS_ORIGIN=http://localhost:3000,http://localhost:3001
# Optional — district feed page cache (omit to run without Redis)
# REDIS_URL=redis://127.0.0.1:6379
# FEED_CACHE_TTL_SEC=30
# Optional — CDN for media (omit to serve /uploads from the API host)
# CDN_BASE_URL=https://cdn.example.com
# Optional — district jobs/alerts digest (batched notifications)
# DIGEST_INTERVAL_SEC=900
# DIGEST_FLUSH_AT=5
```

### Frontend (frontend/.env.local)

```env
NEXT_PUBLIC_API_URL=http://localhost:5000/api
# Optional — same origin as backend CDN_BASE_URL (for relative /uploads paths)
# NEXT_PUBLIC_CDN_URL=https://cdn.example.com
```

TURN is required for reliable live video and calls on many mobile networks. Set `TURN_URLS` plus either `TURN_SECRET` (coturn REST) or `TURN_USERNAME` / `TURN_CREDENTIAL` on the backend. The browser fetches ICE servers from the authenticated `/api/webrtc/ice` endpoint.

Behind a reverse proxy, set `TRUST_PROXY` to the hop count (production defaults to `1`) so rate limits see the real client IP. Redis-backed rate limits fail closed if Redis errors.

The frontend links `/manifest.json` and registers a service worker for install, offline shell, and Web Push. Set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` on the backend (`npx web-push generate-vapid-keys`) so closed-app notifications can be delivered.

The Android app lives in `mobile/`. It opens the same website, so browser and Play Store users share one UI. Keep `frontend/` for the web. See `mobile/README.md`.

## Features

- **Feed** — local news swipe, photos/video, live & press meet, WhatsApp share, trusted and verified badges, UPI tips  
- **Chat** — DMs, groups, voice notes, attachments, view once, 1:1 video  
- **Jobs / Events / Civic / Alerts / Classifieds** — local boards + urgent alerts + marketplace  
- **Circles** — communities + ward/panchayat bulletins  
- **Notifications** — in-app bell + district alert pushes  
- **Admin** — desk for jobs, live, reports, members, civic, alerts, classifieds, circles, chat, bans, and audit; admin sign-in uses an email MFA code  
- **Auth** — email + password (min 8), email OTP, phone OTP, forgot password; access token stays in memory with an HttpOnly refresh cookie  
- **Location** — GPS plus place search for district, mandal, and village  
- **Safety** — block, report reasons, appeals, community guidelines, and privacy pages  



## Docker (Phase 2)

```bash
cp .env.docker.example .env   # set JWT_SECRET + DB password
docker compose up --build
```

- Web: http://localhost:3000  
- API: http://localhost:5000 (`/api/health`)  
- Postgres: `localhost:5432` · Redis: `localhost:6379`  

Compose defaults: `PROTECT_UPLOADS=true`, `CORS_ALLOW_NO_ORIGIN=false`. Always override `JWT_SECRET` (and DB password) before any shared use. When `REDIS_URL` is set, Socket.IO uses the Redis adapter for multi-instance fan-out, revoked access tokens are stored in Redis, and live publisher maps are shared across instances. District digest flushes use a Postgres advisory lock so only one process sends each batch.

## Production checklist

```bash
# Backend
cd backend && npm run migrate && npm run build && NODE_ENV=production npm start

# Frontend
cd frontend && npm run build && npm start
```

Before going live:

1. Set a strong `JWT_SECRET` (32+ chars) — server refuses to boot in production without it  
2. Set `CORS_ORIGIN` to your real HTTPS origins only  
3. Media URLs are HMAC-signed when `NODE_ENV=production` (or `PROTECT_UPLOADS=true`)  
4. Set `CDN_BASE_URL` (+ `NEXT_PUBLIC_CDN_URL`) so feed images hit a CDN; leave unset to keep local `/uploads`  
5. Configure TURN for reliable WebRTC  
6. Use a managed Postgres and reverse proxy (HTTPS)  
7. Public list APIs (jobs/events/civic/alerts/classifieds) are rate-limited (~60 GET/min/IP in production)  
8. Point your LB at `/api/health` (ready) and `/api/health/live` (alive); health routes skip the global API rate limit  
9. Schedule `pg_dump` backups (`docs/ops/BACKUP_RESTORE.md`) and set `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` for error tracking  

## Scripts

| Command | Where | What |
|---------|--------|------|
| `npm run dev` | frontend or backend | Start that app in development |
| `npm run migrate` | backend | Schema + versioned migrations |
| `npm run seed` | backend | Clears all users/content (no sample accounts) |
| `npm run create-admin` | backend | Creates/updates super admin from `SUPER_ADMIN_*` in `.env` |
| `npm run build` | frontend or backend | Production build |
| `npm test` | backend | Vitest unit tests |
| `npm run db:backup` | backend (Windows) | `pg_dump` via docs/ops scripts |
| `bash ../docs/ops/scripts/backup-db.sh` | backend (Linux/macOS) | `pg_dump` via docs/ops scripts |
| `npm run test:e2e` | frontend | Playwright smoke for landing, login, and logged-out `/app` |
| `docker compose up --build` | repo root | Postgres + Redis + API + Web |
