# Akasavani

Hyperlocal social network for India — local news, circles, jobs, events, civic voice, and WhatsApp-style chat.

## Project structure

```
Akasavani/
├── frontend/          # Next.js 15 (UI) — http://localhost:3000
│   └── src/modules/   # feed, chat, circles, jobs, events, civic, profile, admin, live
├── backend/           # Express + Postgres + Socket.IO — http://localhost:5000
│   └── src/modules/   # matching API modules + uploads/health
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

Optional TURN (improves video calls / live behind strict NATs) — set matching values on backend and `NEXT_PUBLIC_TURN_*` on frontend.

## Features

- **Feed** — local news swipe, photos/video, live & press meet, WhatsApp share, verified badges, UPI tips  
- **Chat** — DMs, groups, voice notes, attachments, view once, 1:1 video  
- **Jobs / Events / Civic / Alerts / Classifieds** — local boards + urgent alerts + marketplace  
- **Circles** — communities + ward/panchayat bulletins  
- **Notifications** — in-app bell + district alert pushes  
- **Admin** — approvals, people filters, role requests  
- **Auth** — email + password / OTP via SendGrid; role requests at register  



## Docker (Phase 2)

```bash
cp .env.docker.example .env   # set JWT_SECRET + DB password
docker compose up --build
```

- Web: http://localhost:3000  
- API: http://localhost:5000 (`/api/health`)  
- Postgres: `localhost:5432` · Redis: `localhost:6379`  

Compose defaults: `PROTECT_UPLOADS=true`, `CORS_ALLOW_NO_ORIGIN=false`. Always override `JWT_SECRET` (and DB password) before any shared use. When `REDIS_URL` is set, Socket.IO uses the Redis adapter for multi-instance fan-out.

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
| `docker compose up --build` | repo root | Postgres + Redis + API + Web |
