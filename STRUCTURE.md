# Akasavani — folder map

Use this while debugging. Routes stay thin; real UI/logic lives in **modules**.

## Root

```
Akasavani/
├── frontend/          # Next.js UI → :3000 (own package.json)
├── backend/           # Express API → :5000 (own package.json)
├── mobile/            # Android app (Capacitor shell around the website)
├── README.md
└── STRUCTURE.md       # this file
```

## Ports

| Service  | Default | Config |
|----------|---------|--------|
| Frontend | 3000    | Next.js |
| Backend  | 5000 (or 5001) | `PORT` in `backend/.env` — match frontend `NEXT_PUBLIC_API_URL` |
| Postgres | 5432    | `DB_PORT` |

Health: `GET http://localhost:5000/api/health`

## Backend (`backend/src`)

```
src/
├── server.ts                 # process entry (listen + Socket.IO)
├── app.ts                    # Express: helmet, CORS, rate-limit, media signing
├── config/
│   └── env.ts                # JWT, CORS, DB, TURN, protectUploads
├── modules/                  # ★ feature modules
│   ├── index.ts              # mounts all /api routes
│   ├── auth/
│   ├── feed/                 # posts / news feed
│   ├── circles/
│   ├── jobs/
│   ├── events/
│   ├── civic/
│   ├── chat/
│   ├── live/
│   ├── admin/
│   ├── alerts/
│   ├── classifieds/
│   ├── location/             # place search + reverse geocode
│   ├── safety/               # blocks and appeals
│   └── health/               # DB-aware liveness
├── shared/
│   ├── database/
│   │   ├── postgres.ts
│   │   ├── schema.sql
│   │   ├── schema-location.sql
│   │   ├── migrate.ts        # schema + versioned migrations/
│   │   └── migrations/       # 002_*.sql …
│   ├── middleware/
│   │   ├── auth.middleware.ts
│   │   ├── rateLimit.ts
│   │   └── uploadGuard.ts
│   ├── security/
│   │   ├── mediaSign.ts
│   │   └── signJsonMedia.ts
│   ├── realtime/
│   │   └── socket.ts
│   └── types/
└── seed/
    └── seed-database.ts
```

| Module   | API prefix       | Purpose                    |
|----------|------------------|----------------------------|
| auth     | `/api/auth`      | Register, login, OTP, reset, MFA |
| location | `/api/location`  | Place search / reverse     |
| safety   | `/api/safety`    | Blocks and appeals         |
| alerts   | `/api/alerts`    | District alerts            |
| classifieds | `/api/classifieds` | Local marketplace     |
| feed     | `/api/posts`     | Local news / posts         |
| circles  | `/api/circles`   | Communities / parties      |
| jobs     | `/api/jobs`      | Local jobs                 |
| events   | `/api/events`    | Local events               |
| civic    | `/api/civic`     | Grievance reports          |
| chat     | `/api/chat`      | DMs, groups, requests      |
| live     | `/api/live`      | Live / press meet sessions |
| admin    | `/api/admin`     | Moderation                 |
| health   | `/api/health`    | Liveness + DB check        |

## Frontend (`frontend/src`)

```
src/
├── app/                      # Next App Router pages (thin)
├── modules/                  # ★ feature UI
│   ├── feed/
│   ├── chat/                 # Messages + call overlays
│   ├── circles/
│   ├── jobs/
│   ├── events/
│   ├── civic/
│   ├── live/
│   ├── alerts/
│   ├── classifieds/
│   ├── radio/
│   ├── profile/
│   └── admin/
├── shared/
│   ├── components/ui/
│   ├── providers/            # Auth, ChatCall, Toast, …
│   ├── realtime/             # socket, chatCall, liveWebRtc, iceConfig
│   ├── services/api-client.ts
│   └── i18n/
└── …
```

## Env files

- `backend/.env` ← copy from `backend/.env.example`
- `frontend/.env.local` ← copy from `frontend/.env.example`
