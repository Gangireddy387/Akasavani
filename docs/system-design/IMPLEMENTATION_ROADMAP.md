# Implementation Roadmap

**Principle:** Preserve APIs, data, and working modules. Incremental PRs. No technology for checkbox purposes.  
**Gate:** No major code changes until product owner approves this roadmap (or a subset).

---

## Current state (audit summary)

| Layer | Stack | Maturity |
|-------|-------|----------|
| Frontend | Next 15 / React 19 / Socket.IO client | Feature-rich; weak tests/security hardening |
| Backend | Express / pg / Socket.IO / optional Redis | Solid domain APIs; fat routes; single-node realtime |
| Data | Postgres migrations 000–010 | Good indexes/feed cursor; no backups/audit |
| Ops | README + env examples | No Docker/CI/observability |

---

## Priority order (binding)

1. Security gaps  
2. Data integrity  
3. Performance bottlenecks  
4. Reliability  
5. Scalability  
6. Distributed patterns (only when needed)  
7. Advanced design patterns  
8. AI (only with product need)  
9. Advanced observability  

---

## Phase 0 — Stabilize (P0) — ~1–2 weeks

| ID | Work item | Outcome | Breaking? | Status |
|----|-----------|---------|-----------|--------|
| 0.1 | `asyncHandler` + ensure all routes forward rejections | No silent 500 crashes | No | **Done** (2026-12-18) |
| 0.2 | Admin/moderation **audit_events** migration + write on approve/reject/hide/delete/role changes | Forensic trail | No (additive) | **Done** (2026-12-18) |
| 0.3 | Backup script (`pg_dump`) + restore runbook under `docs/ops/` | DR baseline | No | **Done** (2026-12-18) |
| 0.4 | Document auth threat model; decide cookie-vs-Bearer plan (design ADR only first) | Informed P0.5 | No | **Done** — [ADR-011](./ADR-011-AUTH-THREAT-MODEL.md) |

**Exit criteria:** Audit writes verified; backup dry-run documented; async errors covered by a smoke test.

**Approval needed before:** Changing token storage to httpOnly cookies (0.5).

### Phase 0 delivery notes

- `wrapRouterAsync` applied in `backend/src/modules/index.ts` for all `/api/*` routers  
- Migration `011_audit_events.sql`; writers in `admin.routes.ts`  
- Ops: `docs/ops/BACKUP_RESTORE.md` + `docs/ops/scripts/*`  
- Auth transport **not** changed (await Option A/B/C approval)

---

## Phase 1 — Quality foundation (P1) — ~2–4 weeks

| ID | Work item | Outcome | Status |
|----|-----------|---------|--------|
| 1.1 | Vitest for backend: auth middleware, feed/keyset cursor, admin RBAC gate | Regression safety | **Done** |
| 1.2 | Structured logger (pino) + `x-request-id` | Debuggable prod | **Done** |
| 1.3 | Cursor/keyset pagination for jobs, events, civic, alerts, classifieds, notifications | Predictable latency | **Done** |
| 1.4 | Chat message history pagination | Chat scale | **Done** |
| 1.5 | Extract `feed.service` / `admin.moderation.service` from fat routes | Testability | **Done** |

**Exit criteria:** CI-ready test command locally; at least one board API paginated without breaking old clients (additive params). ✅ (`npm test`, additive cursors)

**Note:** Chat list without `cursor` now returns the **latest** page (default 50), not the oldest 200 — additive `hasMore`/`nextCursor` for history.

---

## Phase 2 — Delivery & performance (P2) — ~2–3 weeks

| ID | Work item | Outcome | Status |
|----|-----------|---------|--------|
| 2.1 | Docker Compose: postgres, redis, api, web | One-command env | **Done** |
| 2.2 | GitHub Actions: lint, `tsc`, test, migrate-check | Continuous quality | **Done** |
| 2.3 | `pg` pool tuning + optional `compression` | Throughput | **Done** |
| 2.4 | Frontend: `next/image` / media URL allowlist hardening | Perf + XSS reduction | **Done** |
| 2.5 | Redis-backed rate limit when `REDIS_URL` set | Multi-instance prep | **Done** |

**Exit criteria:** `docker compose up` documented in README; CI green on main. ✅ (docs + workflow; push to GitHub to see Actions)

---

## Phase 3 — Scale realtime & jobs (P1.5 / P3) — as traffic demands

| ID | Work item | Trigger to start |
|----|-----------|------------------|
| 3.1 | Socket.IO Redis adapter + sticky session notes | >1 API replica |
| 3.2 | Postgres advisory lock or BullMQ for district digest | Digest missed under multi-instance |
| 3.3 | Idempotency-Key on create job/alert/classified | Duplicate POSTs observed |
| 3.4 | Timeouts + simple circuit around SendGrid / Radio Garden | Vendor blips affecting UX |

**Avoid:** Kafka/Rabbit until sustained event volume or multiple consumers need the same stream.

---

## Phase 4 — Auth hardening (P0.5 / P3) — gated

| ID | Work item | Requires approval |
|----|-----------|-------------------|
| 4.1 | httpOnly Secure cookie session **or** BFF token pattern | Yes — auth UX/security tradeoff |
| 4.2 | Refresh token rotation + revoke list | Yes |
| 4.3 | Optional MFA (TOTP) for admin/super_admin | Yes |
| 4.4 | Enable Content-Security-Policy after inventory | Yes |

---

## Phase 5 — Observability (P2–P3)

| ID | Work item |
|----|-----------|
| 5.1 | Metrics endpoint or OpenTelemetry traces (start small: latency, 5xx, socket connects) |
| 5.2 | Error tracking (e.g. Sentry) for frontend + backend |
| 5.3 | Define SLIs: feed p95, chat deliver, health success rate |

---

## Phase 6 — Explicitly deferred (P4 / N/A)

| Item | Reason |
|------|--------|
| Microservices split | Modular monolith still fits team/load |
| Kubernetes / Helm | Need containers + metrics first |
| CQRS / event sourcing | Complexity >> benefit today |
| DB sharding | District indexes + pagination first |
| AI / RAG / vector DB | No product requirement in codebase |
| OAuth/OIDC | Nice-to-have after cookie/session story |

---

## Per-phase delivery checklist

After each approved phase:

- [ ] Run existing scripts (`lint`, `tsc`, migrate)  
- [ ] Add/adjust tests for changed behavior  
- [ ] Confirm backward-compatible APIs (or document approved breaks)  
- [ ] Update `GAP_ANALYSIS.md` statuses  
- [ ] Update this roadmap checkboxes  
- [ ] Note results in PR / short `docs/system-design/CHANGELOG.md` (create when first phase ships)

---

## Suggested first approval package

If you approve a **minimal first slice**, implement only:

1. Phase 0.1 async error wrapper  
2. Phase 0.2 audit_events  
3. Phase 0.3 backup scripts  
4. Phase 1.1 first backend test suite (auth + health)

Reply with: **Approve Phase 0**, **Approve Phase 0+1.1**, or a custom subset.
