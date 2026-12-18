# Architecture Decision Records (Audit Baseline)

Decisions below capture **what the codebase already chose** and **what we recommend next**.  
New ADRs should be appended (ADR-00N) when an approved change lands.

---

## ADR-001 — Modular monolith (KEEP)

**Status:** Accepted (as-is)  
**Context:** Hyperlocal social product with many features (feed, chat, jobs, live, admin) and a small ops surface.  
**Decision:** Remain a modular monolith: one Express API + one Next.js frontend + one Postgres.  
**Consequences:**
- (+) Simple deploy, shared transactions, fast feature delivery  
- (−) Must discipline module boundaries; scaling is vertical then careful horizontal  
**Reject for now:** Premature microservices, API gateway, service discovery.

---

## ADR-002 — Raw SQL via `pg` (KEEP)

**Status:** Accepted (as-is)  
**Context:** Sequelize/ORM was considered in the upgrade prompt, but the app already uses parameterized SQL + mappers + SQL migrations.  
**Decision:** Continue raw `pg` + mappers; do **not** introduce Sequelize unless a greenfield module needs it.  
**Consequences:**
- (+) Control over indexes/keyset queries; migrations already SQL  
- (−) No ORM validations; discipline required for transactions  
**Note:** Reuse existing patterns; “reuse Sequelize models” from the master prompt does not apply — there are none.

---

## ADR-003 — JWT Bearer auth from SPA (REVISIT)

**Status:** Accepted short-term; **pending redesign approval**  
**Context:** Frontend stores JWT in localStorage/sessionStorage; APIs use `Authorization: Bearer`.  
**Decision (current):** Keep Bearer for compatibility.  
**Detailed threat model:** [ADR-011-AUTH-THREAT-MODEL.md](./ADR-011-AUTH-THREAT-MODEL.md) (Phase 0.4).  
**Follow-up options (choose later):**
1. httpOnly Secure cookie + CSRF strategy  
2. BFF that holds tokens server-side  
**Consequences of status quo:** XSS can exfiltrate tokens; mitigated partly by React text rendering but media URLs remain a risk surface.

---

## ADR-004 — Geographic soft multi-tenancy (KEEP + harden)

**Status:** Accepted  
**Context:** Isolation by `district` (and related location fields), not `tenant_id` / RLS.  
**Decision:** Keep district TEXT filtering + `requireDistrictQuery` for public lists.  
**Improvements:** Document admin cross-district power; add audit log; consider RLS only if compliance requires DB-enforced isolation.

---

## ADR-005 — Optional Redis as cache, not message bus (KEEP)

**Status:** Accepted  
**Context:** `REDIS_URL` enables feed page cache + view NX dedupe; app runs without Redis.  
**Decision:** Redis remains optional cache. Do not require Redis for core CRUD.  
**Later:** Redis adapter for Socket.IO and rate-limit store when running multiple API instances.

---

## ADR-006 — Socket.IO for realtime + signaling (KEEP)

**Status:** Accepted  
**Context:** Chat, live, admin notifications, WebRTC signaling share Socket.IO.  
**Decision:** Keep Socket.IO on the API process.  
**Scale path:** Redis adapter + load balancer sticky sessions before adding a second API replica.  
**Reject for now:** Replacing with Kafka “because events.”

---

## ADR-007 — Custom SQL migrations (KEEP)

**Status:** Accepted  
**Evidence:** `migrate.ts` + `schema_migrations` + numbered files `002`–`010`.  
**Decision:** Continue reversible, additive SQL migrations; never drop tables without explicit approval.

---

## ADR-008 — Fat route modules → incremental services (EVOLVE)

**Status:** Proposed  
**Context:** Business logic concentrated in `*.routes.ts`.  
**Decision:** Extract services **module by module** (feed, admin, chat first) without changing HTTP contracts.  
**Non-goal:** Big-bang clean architecture rewrite.

---

## ADR-009 — No AI stack until product need (DEFER)

**Status:** Accepted  
**Context:** No LLM/RAG/vector usage in repo.  
**Decision:** Do not add AI infrastructure for system-design completeness. Revisit when there is a concrete feature (e.g. local news summarization).

---

## ADR-010 — Containers & CI before Kubernetes (SEQUENCE)

**Status:** Proposed  
**Decision:** Docker Compose + GitHub Actions first. Kubernetes/Helm only after multi-instance need and metrics exist.

---

## Decision log template (future)

```md
## ADR-0XX — Title
**Status:** Proposed | Accepted | Superseded  
**Date:**  
**Context:**  
**Decision:**  
**Consequences:**  
```
