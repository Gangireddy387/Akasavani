# System design delivery changelog

## 2026-12-18 — Phase 2 approved & shipped

### 2.1 Docker Compose
- Root `docker-compose.yml` — postgres, redis, api, web
- `backend/Dockerfile`, `frontend/Dockerfile` + dockerignores

### 2.2 CI
- `.github/workflows/ci.yml` — backend `tsc` + vitest + migrate; frontend `tsc` + lint

### 2.3 Performance
- `pg` pool max/idle/connect timeouts (`DB_POOL_*`)
- `compression` middleware on Express

### 2.4 Media hardening
- `resolveMediaUrl` / `isAllowedMediaUrl` host allowlist
- `SafeImage` (`next/image` when sized) wired into media gallery
- `next.config.ts` remotePatterns from API/CDN env

### 2.5 Redis rate limits
- Optional Redis store for auth/api/public-read/radio limiters when `REDIS_URL` set

### Verification
- Backend `tsc` + `npm test` (13) pass  
- Frontend `tsc` pass  

---

## 2026-12-18 — Phase 1 approved & shipped

### 1.1 Tests
- Vitest (`npm test`) — 13 tests: keyset cursor, auth middleware, asyncHandler, admin RBAC gate

### 1.2 Logging
- `pino` logger + `x-request-id` middleware (`shared/logging/logger.ts`)
- Request finish logs; errors go through structured logger

### 1.3–1.4 Pagination (additive `cursor` / `limit` / `nextCursor` / `hasMore`)
- Jobs, events, civic, alerts, classifieds, notifications
- Chat messages: latest page by default (DESC then reverse); cursor loads older

### 1.5 Service extraction
- `admin.moderation.service.ts` (hide/delete/job/live status + `isManagerRole`)
- `feed.cursor.ts` / `feed.service.ts` + shared `keysetCursor.ts`

### Verification
- `npm test` — 13/13 pass  
- `npx tsc --noEmit` — clean  

---

## 2026-12-18 — Phase 0 approved & shipped

### 0.1 Async error forwarding
- Added `backend/src/shared/middleware/asyncHandler.ts` (`asyncHandler`, `wrapRouterAsync`)
- All `/api/*` routers wrapped in `backend/src/modules/index.ts`
- Central handler understands `HttpError` + `ZodError` (`backend/src/app.ts`)

### 0.2 Audit trail
- Migration `011_audit_events.sql` applied
- `writeAuditEvent` helper; wired on admin approve/reject/role/verified/create, post hide/delete, job status, live-session status

### 0.3 Backups
- `docs/ops/BACKUP_RESTORE.md`
- Scripts: `docs/ops/scripts/backup-db.{ps1,sh}`, `restore-db.{ps1,sh}`
- `npm run db:backup` (Windows) from backend
- `backups/` gitignored

### 0.4 Auth threat model (design only)
- `docs/system-design/ADR-011-AUTH-THREAT-MODEL.md`
- **No** cookie/session code change pending Option A/B/C approval

### Verification
- `npm run migrate` → applied `011_audit_events.sql`
- Phase 0 TypeScript files clean; pre-existing `chat.routes.ts` / `socket.ts` errors remain (out of Phase 0 scope)
