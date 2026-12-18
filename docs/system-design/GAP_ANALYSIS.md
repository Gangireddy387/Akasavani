# Akasavani — System Design Gap Analysis

**Date:** 2026-12-18  
**Scope:** Existing monolith (`frontend/` Next.js 15 + `backend/` Express + Postgres + Socket.IO)  
**Method:** Codebase inspection only — classifications require verified usage, not dependency presence.  
**Status:** Audit complete. **Phase 0 implemented** (2026-12-18) — see [CHANGELOG.md](./CHANGELOG.md).

---

## 1. Existing architecture (as-is)

```
Akasavani/
├── frontend/     Next.js 15 App Router, React 19, Tailwind 4, Socket.IO client
│   └── src/modules/* + src/shared/* (providers, api-client, ui, i18n)
├── backend/      Express (ESM TS), pg Pool, Socket.IO, optional Redis, SendGrid
│   └── src/modules/* + src/shared/* (middleware, database, cache, realtime, mail)
└── docs/         (this audit)
```

**Runtime model:** Modular monolith. Feature folders on both sides. Fat Express route modules (no controller/service/repo layer). Client-heavy Next app with JWT in web storage. Geographic soft multi-tenancy via district TEXT columns (not DB RLS).

**Strengths already in production code:**
- JWT + bcrypt + email OTP
- Helmet, CORS allowlist, multi-tier rate limits, Zod on writes
- Signed media URLs (prod), MIME allowlists, upload auth
- Redis optional feed page cache + view dedupe
- Socket.IO rooms (user/district/admins/live) + WebRTC signaling
- Keyset feed pagination + supporting indexes
- Health live/ready endpoints
- Numbered SQL migrations + `schema_migrations`
- Role model (citizen/reporter/admin/super_admin/politician) with admin gates

---

## 2. Classification legend

| Code | Meaning |
|------|---------|
| **FULLY** | Implemented, configured, and used in runtime paths |
| **PARTIAL** | Present but incomplete, narrow scope, or missing production hardening |
| **NOT** | Absent from code/config (dependency alone does not count) |
| **NEEDS IMPROVEMENT** | Exists but quality/safety/scale gaps are material |
| **N/A** | Not appropriate for current product stage / architecture choice |

---

## 3. Checklist by category

### A. Software Architecture

| Concept | Status | Evidence / notes |
|---------|--------|------------------|
| Modular architecture | **FULLY** | `backend/src/modules/*`, `frontend/src/modules/*` |
| Modular monolith | **FULLY** | Single deployable API + SPA-style Next app |
| Microservices readiness | **PARTIAL** | Module boundaries exist; shared DB + in-process socket state block easy split |
| Clean architecture | **NOT** | No domain/application/infra layers |
| Layered architecture | **PARTIAL** | Routes + shared libs; no services/repos |
| Domain-driven design | **NOT** | No bounded contexts / aggregates as first-class design |
| API Gateway | **N/A** | Single Express app; introduce only at multi-service stage |
| Backend for Frontend | **N/A** | Frontend talks REST + sockets directly |
| Service discovery | **N/A** | Single process |
| Event-driven architecture | **PARTIAL** | Socket emits + digest queue table; no durable event bus |
| Service boundaries | **PARTIAL** | Feature modules clear; cross-module SQL/coupling high |
| Dependency injection | **NOT** | Direct imports |
| Separation of concerns | **NEEDS IMPROVEMENT** | Fat `*.routes.ts` (esp. feed/admin/chat) |

### B. Scalability

| Concept | Status | Evidence / notes |
|---------|--------|------------------|
| Horizontal scaling | **PARTIAL** | Stateless JWT helps; Socket.IO memory + rate-limit memory + digest flush are process-local |
| Vertical scaling | **FULLY** | Single Node process can scale up (ops, not code) |
| Stateless services | **PARTIAL** | HTTP mostly stateless; sockets + in-memory maps are stateful |
| Load balancing | **NOT** | No LB/deploy config in repo |
| Auto-scaling readiness | **NOT** | No container/k8s/health-driven scale docs wired |
| Database sharding | **N/A** | Premature; district indexes sufficient now |
| Database partitioning | **NOT** | No table partitions |
| Read replicas | **NOT** | Single Postgres |
| Consistent hashing | **N/A** | Not needed yet |
| CDN | **PARTIAL** | Optional `CDN_BASE_URL` / `NEXT_PUBLIC_CDN_URL` rewrite; not required |
| Distributed caching | **PARTIAL** | Redis feed cache only |
| Connection pooling | **FULLY** | Phase 2: max/idle/connect timeouts via `DB_POOL_*` |

### C. Database

| Concept | Status | Evidence / notes |
|---------|--------|------------------|
| Normalization | **FULLY** | Relational model users/posts/likes/chat etc. |
| Denormalization | **PARTIAL** | Engagement counters on posts; location denormalized as TEXT |
| Indexing | **FULLY** | District + feed keyset + chat indexes in schema/migrations |
| Composite indexes | **FULLY** | e.g. `(created_at, id)`, district+created partial |
| Query optimization | **PARTIAL** | Feed batched authors; many boards still `LIMIT` without cursors |
| Replication | **NOT** | |
| Sharding | **N/A** | |
| Partitioning | **NOT** | |
| Materialized views | **NOT** | |
| Optimistic locking | **NOT** | No version columns |
| Pessimistic locking | **PARTIAL** | `FOR UPDATE` on like toggle path |
| Transaction management | **PARTIAL** | Some BEGIN/COMMIT; many multi-step writes unwrapped |
| Migration strategy | **FULLY** | Custom runner + `schema_migrations` |
| Backup and recovery | **PARTIAL** | Phase 0: `docs/ops` pg_dump/restore scripts + runbook (manual; no WAL/PITR yet) |
| Multi-tenant isolation | **PARTIAL** | App-level district filters; no RLS; admins cross-district |

### D. Distributed Systems

| Concept | Status | Evidence / notes |
|---------|--------|------------------|
| CAP considerations | **PARTIAL** | Implicit AP for sockets/cache; Postgres CP for writes — undocumented |
| ACID | **PARTIAL** | Postgres ACID when transactions used |
| BASE | **PARTIAL** | Feed cache + socket fanout eventual |
| Strong consistency | **PARTIAL** | Primary DB reads/writes |
| Eventual consistency | **PARTIAL** | Redis feed pages, digest batching |
| Distributed transactions | **NOT** | |
| 2PC | **N/A** | |
| Saga | **N/A** | No multi-service workflows yet |
| CQRS | **NOT** | |
| Event sourcing | **NOT** | |
| Outbox pattern | **NOT** | Digest table is adjacent, not full outbox |
| Inbox pattern | **NOT** | |
| Idempotency | **PARTIAL** | `ON CONFLICT` likes/OTP/views; no Idempotency-Key middleware |
| Leader election | **NOT** | Digest flush is process-local |
| Distributed locking | **PARTIAL** | Redis `SET NX` for views; no general lock lib |

### E. Messaging and Events

| Concept | Status | Evidence / notes |
|---------|--------|------------------|
| Message queues | **NOT** | No Bull/Rabbit/SQS |
| Pub/Sub | **PARTIAL** | Socket.IO rooms |
| Kafka / RabbitMQ | **N/A** | Do not add until volume justifies |
| Event streaming | **NOT** | |
| Dead-letter queues | **NOT** | |
| Retry mechanisms | **PARTIAL** | Client reconnect; no server job retry policy |
| Message ordering | **PARTIAL** | Per-room socket order only |
| Consumer groups | **NOT** | |
| Backpressure | **NOT** | |
| WebSockets | **FULLY** | Socket.IO |
| SSE | **NOT** | |
| gRPC | **N/A** | |
| Webhooks | **NOT** | |

### F. Performance

| Concept | Status | Evidence / notes |
|---------|--------|------------------|
| Redis caching | **FULLY** | Feed pages when `REDIS_URL` set |
| Cache-aside | **FULLY** | Feed get → miss → DB → set |
| Write-through / write-behind | **NOT** | |
| Cache invalidation | **PARTIAL** | District invalidate on writes |
| Rate limiting | **FULLY** | Global + auth + public-read + radio |
| Token/leaky bucket | **PARTIAL** | Phase 2: Redis store when `REDIS_URL` set; else memory |
| Request batching | **PARTIAL** | Feed author enrichment batched |
| Pagination | **PARTIAL** | Phase 1: feed + boards + notifications + chat keyset; UI load-more still optional |
| Lazy loading | **PARTIAL** | Frontend route/code split via App Router; images not `next/image` |
| Compression | **FULLY** | Phase 2: `compression()` in `app.ts` |
| Async processing | **PARTIAL** | Digest interval; uploads sync |
| DB query optimization | **PARTIAL** | Indexes good; N+1 reduced on feed; elsewhere uneven |

### G. Reliability

| Concept | Status | Evidence / notes |
|---------|--------|------------------|
| Circuit breaker | **NOT** | |
| Retry + exponential backoff | **NOT** | Server-side; client limited |
| Timeout management | **PARTIAL** | Some client fetch; pool/query timeouts not tuned |
| Bulkhead | **NOT** | |
| Health checks | **FULLY** | `/api/health`, `/api/health/live` |
| Failover | **NOT** | |
| Graceful degradation | **PARTIAL** | Redis optional; SendGrid console fallback |
| Disaster recovery | **NOT** | |
| Backup/restore | **NOT** | |
| High availability | **NOT** | Single instance assumed |
| Multi-region | **N/A** | Premature |

### H. Security

| Concept | Status | Evidence / notes |
|---------|--------|------------------|
| OAuth 2.0 / OIDC | **NOT** | |
| JWT | **FULLY** | Access tokens; prod secret enforcement |
| MFA | **NOT** | OTP is alternate login, not 2FA |
| RBAC | **PARTIAL** | Role checks inline; no shared `requireRole` |
| ABAC | **NOT** | |
| Encryption at rest | **NOT** | Relies on infra (disk/DB) — not app-managed |
| Encryption in transit | **PARTIAL** | Assumed TLS at reverse proxy; not enforced in app |
| Secrets management | **PARTIAL** | `.env`; prod JWT checks; no vault |
| API security | **FULLY** | Auth + rate limit + Zod + helmet (CSP off) |
| SQL injection prevention | **FULLY** | Parameterized `pg` queries |
| XSS prevention | **PARTIAL** | Phase 2: media host allowlist + SafeImage; JWT-in-storage still open (ADR-011) |
| CSRF protection | **PARTIAL** | Bearer-from-JS reduces classic CSRF; no cookie CSRF tokens |
| Zero-trust | **PARTIAL** | Auth on APIs; client-only route gates |
| Audit logs | **PARTIAL** | Phase 0: `audit_events` + admin mutation writers (2026-12-18) |

### I. DevOps

| Concept | Status | Evidence / notes |
|---------|--------|------------------|
| Linux deployment | **PARTIAL** | Runnable on Linux; no deploy manifests |
| Docker / Compose | **FULLY** | Phase 2: root `docker-compose.yml` + Dockerfiles |
| Kubernetes / Helm | **N/A** | Premature until multi-instance + metrics |
| CI/CD / GitHub Actions | **PARTIAL** | Phase 2: `.github/workflows/ci.yml` (no CD deploy yet) |
| Terraform / IaC | **NOT** | |
| Blue-green / canary / rolling | **NOT** | |

### J. Observability

| Concept | Status | Evidence / notes |
|---------|--------|------------------|
| Centralized logging | **PARTIAL** | Phase 1: pino + `x-request-id` (no shipped log aggregator yet) |
| Metrics | **NOT** | |
| Distributed tracing / OTel | **NOT** | |
| Prometheus / Grafana / ELK | **NOT** | |
| Error tracking | **NOT** | No Sentry etc. |
| Alert management | **NOT** | |
| SLA / SLI / SLO | **NOT** | |

### K. AI Architecture

| Concept | Status | Evidence / notes |
|---------|--------|------------------|
| LLM / RAG / vectors / agents / MCP | **NOT** / **N/A** | No AI deps or modules; do not invent until product need |

---

## 4. Missing / partial features (implementation briefs)

### P0 — Critical

#### P0.1 Async Express error handling — **DONE (Phase 0)**
- **Shipped:** `wrapRouterAsync` on all `/api` routers; `HttpError` + Zod mapping in `app.ts`.

#### P0.2 JWT in web storage + client-only route guards
- **Current:** Token in localStorage/sessionStorage; `/app` gated in client layout only.
- **Missing:** httpOnly cookie session **or** hardened CSP + middleware gate; refresh/revocation strategy.
- **Why:** XSS → account takeover.
- **Complexity:** Medium–High  
- **Security:** High impact  
- **Breaking risk:** Medium (auth transport change needs approval)

#### P0.3 Audit logging for admin/moderation — **DONE (Phase 0)**
- **Shipped:** `011_audit_events.sql` + writers on admin mutations. Expand beyond admin later if needed.

#### P0.4 Automated backup & restore runbook — **DONE (Phase 0, manual)**
- **Shipped:** `docs/ops/BACKUP_RESTORE.md` + scripts. Scheduling/off-host still open.

### P1 — Essential architecture

#### P1.1 Service layer extraction (feed/admin/chat first)
- **Current:** Fat routes.
- **Missing:** `services/` + thin routes; reuse for sockets/tests.
- **Complexity:** Medium (incremental)

#### P1.2 Automated tests (auth, feed cursor, admin RBAC)
- **Current:** Zero project tests.
- **Missing:** Vitest/Jest API tests + critical frontend unit tests.
- **Complexity:** Medium

#### P1.3 Structured logging + request IDs
- **Current:** console.
- **Missing:** pino/winston JSON logs, correlation id middleware.
- **Complexity:** Low–Medium

#### P1.4 Cursor pagination for boards + chat history
- **Current:** Fixed LIMIT / full fetch.
- **Missing:** Keyset APIs matching feed pattern.
- **Complexity:** Medium  
- **API:** Additive query params preferred

#### P1.5 Socket.IO Redis adapter + sticky sessions docs
- **Current:** In-memory rooms/maps.
- **Missing:** Multi-instance realtime.
- **Complexity:** Medium  
- **When:** Before horizontal scale of API

### P2 — Performance / scale

#### P2.1 Docker Compose (api, web, postgres, redis)
- **Complexity:** Low–Medium  
- **Why:** Reproducible local/prod-like env

#### P2.2 CI pipeline (lint, typecheck, test, migrate dry-run)
- **Complexity:** Medium

#### P2.3 Pool tuning, compression, `next/image` / media pipeline
- **Complexity:** Low–Medium

#### P2.4 Distributed rate-limit store (Redis)
- **Complexity:** Low  
- **When:** Multi-instance

### P3 — Advanced engineering

#### P3.1 Durable job queue (replace/augment in-process digest)
- **Alternatives:** Keep Postgres queue + advisory lock; or BullMQ when volume grows
- **Avoid Kafka** until event volume justifies

#### P3.2 Idempotency-Key middleware for payment-like / create endpoints
#### P3.3 Circuit breaker / timeouts around SendGrid & Radio Garden
#### P3.4 Refresh tokens + session revocation
#### P3.5 CSP enablement (after asset inventory)

### P4 — Optional / future

- OAuth/OIDC social login  
- CQRS / event sourcing  
- DB sharding / partitioning  
- Kubernetes / Helm / multi-region  
- AI/RAG (only with clear product use case)  
- ABAC, full zero-trust mesh  

---

## 5. Critical problems (ordered)

1. **No automated tests** — every change is unguarded. (Phase 1)  
2. **Auth token theft surface** (JWT in JS storage) — audit trail now exists; transport redesign pending ADR-011.  
3. ~~Async error gaps~~ — mitigated in Phase 0.  
4. **Horizontal scale blockers** (sockets, rate limit, digest) undocumented as single-node.  
5. **Board/chat unbounded reads** vs feed’s good pagination.  
6. **No Docker/CI** — backup scripts exist; containers/CI still open.  
7. **Fat modules** — maintainability tax growing with features.

---

## 6. Recommended improvements (do / don’t)

**Do next (after approval):** P0.1 → P0.4 → P1.2 → P1.3 → P1.4 → P2.1 → P2.2 → P1.1 (incremental) → P1.5 when scaling.

**Don’t add yet:** Kafka, MongoDB, Kubernetes, microservices split, AI stack — they do not match current load/architecture evidence.

---

## 7. Tracker

| Doc | Purpose |
|-----|---------|
| [IMPLEMENTATION_ROADMAP.md](./IMPLEMENTATION_ROADMAP.md) | Phased plan + approval gates |
| [ARCHITECTURE_DECISIONS.md](./ARCHITECTURE_DECISIONS.md) | ADRs for keep/change choices |
| [TECHNICAL_DEBT.md](./TECHNICAL_DEBT.md) | Debt register |
| [FEATURE_DEPENDENCIES.md](./FEATURE_DEPENDENCIES.md) | Dependency graph for gaps |

**Next step:** Await explicit approval before any application code changes.
