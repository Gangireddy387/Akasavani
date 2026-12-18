# ADR-011 — Auth threat model (Phase 0.4 design only)

**Status:** Accepted as analysis; **cookie/session migration not implemented**  
**Date:** 2026-12-18  
**Related:** [ARCHITECTURE_DECISIONS.md](./ARCHITECTURE_DECISIONS.md) ADR-003

---

## Current design

| Piece | Implementation |
|-------|----------------|
| Credential proof | Email+password (bcrypt) or email OTP |
| Session credential | JWT access token (`Authorization: Bearer`) |
| Client storage | `localStorage` + `sessionStorage` (`akasavani_token`) |
| Route protection | Client layout redirect; APIs enforce JWT |
| Transport | Assumed TLS at reverse proxy in production |

---

## Threats

| Threat | Likelihood | Impact | Notes |
|--------|------------|--------|-------|
| XSS steals JWT from web storage | Medium | Critical | Any XSS becomes account takeover |
| Token replay until expiry | Medium | High | No server-side revocation list |
| CSRF on cookie auth (if migrated poorly) | — | High | Not applicable to Bearer-from-JS today |
| Weak JWT secret in prod | Low (guarded) | Critical | `env.ts` rejects weak secrets in production |
| OTP brute force | Low | High | Rate limits + attempt counters exist |
| Admin abuse without trail | Medium | High | Mitigated in Phase 0.2 via `audit_events` |

---

## Options for Phase 4 (require separate approval)

### Option A — Stay Bearer + harden
- Strict CSP, no inline scripts without nonces  
- Media URL allowlist  
- Short JWT TTL + refresh tokens with rotation  
- Server deny-list for logout/revoke  

**Pros:** Smaller frontend change  
**Cons:** XSS still catastrophic if CSP fails  

### Option B — httpOnly Secure cookie session
- API sets `Set-Cookie` on login (Secure, HttpOnly, SameSite=Lax/Strict)  
- Frontend stops storing JWT in JS  
- Add CSRF token for state-changing requests **or** SameSite=strict + custom header  

**Pros:** Best XSS token-theft mitigation  
**Cons:** CORS/credentials, CSRF design, mobile/native clients need care  

### Option C — BFF (Backend-for-Frontend)
- Next.js server holds session; browser only gets opaque cookie to BFF  
- BFF attaches Bearer to Express  

**Pros:** Strong browser isolation  
**Cons:** More moving parts; SSR/auth coupling  

---

## Recommendation

1. **Short term (done in Phase 0):** keep Bearer; ship audit trail + async error safety + backups.  
2. **Next auth approval package:** Option B (httpOnly cookies) **or** Option A (short TTL + refresh + CSP) — product owner chooses.  
3. Do **not** enable MFA until session transport decision is made (MFA binds to the session model).

---

## Decision required from owner (later)

Reply later with one of:

- `Approve auth Option A`  
- `Approve auth Option B`  
- `Approve auth Option C`  
- `Defer auth transport`

No auth transport code changes ship until that explicit approval.
