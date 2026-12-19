# Technical Debt Register

**Last updated:** 2026-12-18 (audit)  
**Severity:** Critical / High / Medium / Low  
**Interest rate:** How fast the cost grows if ignored

---

## Critical

| ID | Debt | Location | Interest | Mitigation |
|----|------|----------|----------|------------|
| TD-01 | No automated tests | `frontend/`, `backend/` | Very high | Phase 1.1 test suite |
| TD-02 | JWT in web storage | `AuthProvider.tsx` | High (security) | ADR-003 redesign |
| TD-03 | Unbounded async Express errors | Most `*.routes.ts` | ~~High~~ **Paid down Phase 0** | `wrapRouterAsync` on all modules |

---

## High

| ID | Debt | Location | Interest | Mitigation |
|----|------|----------|----------|------------|
| TD-04 | Fat route modules | `feed.routes.ts`, `admin.routes.ts`, chat routes | High | Incremental services |
| TD-05 | No admin audit trail | Admin mutations | ~~High~~ **Paid down Phase 0** | `audit_events` + writers (expand to non-admin later) |
| TD-06 | Process-local realtime/rate-limit/digest | `socket.ts`, rate limit, `districtDigest.ts` | High when scaling | Redis adapter + locks |
| TD-07 | Boards/chat without cursor pagination | jobs/events/civic/alerts/chat APIs + UI | Medium–High | Keyset APIs |
| TD-08 | No backup automation | Ops | ~~High~~ **Partial Phase 0** | Manual scripts done; schedule/off-host still open |
| TD-09 | Client-only `/app` auth gate | `app/app/layout.tsx` | Medium–High | Next middleware / cookie auth |

---

## Medium

| ID | Debt | Location | Interest | Mitigation |
|----|------|----------|----------|------------|
| TD-10 | Helmet CSP disabled | `app.ts` | Medium | Asset inventory + CSP |
| TD-11 | Media URLs rendered without strict allowlist | PostCard / chat media | Medium | Allowlist + `next/image` |
| TD-12 | Console-only logging | Backend | Medium | pino + request id |
| TD-13 | Default `pg.Pool` tuning | `postgres.ts` | Medium | Explicit pool config |
| TD-14 | Inconsistent API port defaults (5000 vs 5001) | `api-client` / `socket.ts` | Low–Medium | Single env contract |
| TD-15 | `STRUCTURE.md` stale vs modules | Root docs | Low | Doc sync |
| TD-16 | Migration `002_security_ops_notes.sql` is no-op | Migrations | Low | Replace with real security notes or audit migration |
| TD-17 | MIME trust without magic-byte sniff | uploads | Medium | File-type sniff |
| TD-18 | Multi-step writes without transactions | Various routes | Medium | Transaction helpers |

---

## Low

| ID | Debt | Location | Interest | Mitigation |
|----|------|----------|----------|------------|
| TD-19 | Custom i18n partial coverage | `translations.ts` | Low | Expand keys gradually |
| TD-20 | No compression middleware | Express | Low | `compression` |
| TD-21 | Studio route stub | `/app/studio` | Low | Removed; admin members nav uses a people icon |
| TD-22 | Legacy `data/db.json` remnant | backend data | Low | Archive/delete when safe |

---

## Intentionally accepted debt

| Item | Why accepted |
|------|----------------|
| Modular monolith (not microservices) | Fits team and traffic |
| No Kafka | Socket.IO + Postgres digest enough |
| No ORM | Raw SQL already invested |
| Soft district tenancy (no RLS) | Product model; harden with audits first |
| AI absent | No product requirement |

---

## Pay-down tracking

| Phase | Debt IDs targeted |
|-------|-------------------|
| Phase 0 | TD-03, TD-05, TD-08 |
| Phase 1 | TD-01 (**partial** — unit tests exist), TD-04 (partial), TD-07 (**partial** — APIs paginated; UI load-more optional), TD-12 (**paid**) |
| Phase 2 | TD-10 (start), TD-11, TD-13, TD-14 |
| Phase 3 | TD-06 |
| Phase 4 | TD-02, TD-09 |
