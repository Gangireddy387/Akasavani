# Feature Dependencies (Gap Closure Graph)

Use this when sequencing work so prerequisites land first.

```
                    ┌─────────────────────┐
                    │  asyncHandler (P0)  │
                    └──────────┬──────────┘
                               │
           ┌───────────────────┼───────────────────┐
           ▼                   ▼                   ▼
   ┌───────────────┐   ┌───────────────┐   ┌────────────────┐
   │ Audit events  │   │ Backup scripts│   │ Structured logs│
   │ (P0)          │   │ (P0)          │   │ (P1)           │
   └───────┬───────┘   └───────────────┘   └────────┬───────┘
           │                                          │
           ▼                                          ▼
   ┌───────────────┐                          ┌───────────────┐
   │ Backend tests │◄─────────────────────────│ Request IDs   │
   │ auth/admin    │                          └───────────────┘
   └───────┬───────┘
           │
           ├──────────────────┬────────────────────┐
           ▼                  ▼                    ▼
   ┌───────────────┐  ┌───────────────┐   ┌────────────────┐
   │ Service layer │  │ Board/chat    │   │ Docker Compose │
   │ extract (P1)  │  │ pagination    │   │ (P2)           │
   └───────────────┘  └───────┬───────┘   └────────┬───────┘
                              │                    │
                              ▼                    ▼
                      ┌───────────────┐    ┌───────────────┐
                      │ Frontend list │    │ CI pipeline   │
                      │ consumers     │    │ (P2)          │
                      └───────────────┘    └───────┬───────┘
                                                   │
                     ┌─────────────────────────────┼─────────────┐
                     ▼                             ▼             ▼
            ┌────────────────┐           ┌──────────────┐  ┌────────────┐
            │ Redis rate     │           │ Socket Redis │  │ Metrics /  │
            │ limit (P2)     │           │ adapter (P3) │  │ Sentry     │
            └───────┬────────┘           └──────┬───────┘  └────────────┘
                    │                           │
                    └─────────────┬─────────────┘
                                  ▼
                         ┌────────────────┐
                         │ Multi-instance │
                         │ API deploy     │
                         └────────┬───────┘
                                  │
                                  ▼
                         ┌────────────────┐
                         │ Durable jobs / │
                         │ advisory locks │
                         └────────────────┘

Auth cookie / refresh / MFA (P0.5–P4)
  depends on: ADR approval + tests + preferably CSP plan
  blocks: full XSS token-theft mitigation

CSP enablement
  depends on: asset inventory, CDN/media URL strategy
  blocked by: inline scripts (appearance boot) needing nonces

Kafka / K8s / CQRS / AI
  depends on: proven need (traffic, product, compliance)
  no upstream dependency from current roadmap
```

---

## Dependency table

| Feature to implement | Depends on | Unblocks |
|----------------------|------------|----------|
| asyncHandler | — | Safer refactors, tests |
| audit_events | migrations practice | Compliance, admin trust |
| backups | — | DR, prod confidence |
| unit/API tests | stable health + auth flows | CI, safe refactors |
| structured logging | — | Incident response, tracing later |
| service extraction | tests (recommended) | Reuse, cleaner sockets |
| board pagination | feed cursor pattern (copy) | Perf, UX |
| Docker Compose | health endpoints (exist) | CI services, onboarding |
| CI | tests + compose or service mocks | Quality gate |
| Redis rate-limit | Redis optional path (exists) | Multi-instance HTTP |
| Socket.IO Redis adapter | Redis + sticky LB | Multi-instance realtime |
| Digest multi-instance | advisory lock or queue | Correct digests under HA |
| Idempotency-Key | logging + tests | Safe retries from clients |
| httpOnly cookies | ADR approval, CSRF plan, frontend auth rewrite | XSS token mitigation |
| MFA | stable auth session model | Admin hardening |
| OTel/metrics | structured logs helpful | SLOs, autoscaling signals |
| Kubernetes | Docker + metrics + multi-instance proven | Large-scale ops |
| AI/RAG | product brief | — |

---

## Parallelizable tracks

After Phase 0 approval, these can proceed in parallel with weak coupling:

1. **Security/compliance:** audit_events, backup, auth ADR  
2. **API quality:** pagination, asyncHandler, tests  
3. **Ops:** Docker Compose, CI  

Do **not** parallelize Socket.IO Redis adapter with untested multi-instance deploy.
