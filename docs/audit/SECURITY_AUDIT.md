# SECURITY AUDIT (Phase 0/1)

**Date:** 2026-12-19  
**Project:** Medhavya Stock Inventory ERP SaaS  
**Auditor:** Independent Senior Software Architect / ERP Consultant  

## 1. Scope

Authentication, authorization, session lifecycle, data access, API security, secret handling, CSP/headers, MFA, tenant isolation, backup/recovery, and application protections.

## 2. Positive Findings

### Authentication
- **Separate platforms**: `/super-admin/login` uses distinct audience (`platform`), cookies `erp_<aud>_v2`, platform-only paths.
- **MFA/TOTP**: local TOTP enrollment/challenge, single-use recovery codes, replay protection, rate-limited (`auth:reset` 10 req/min).
- **Password reset**: one-time token (64 hex chars, SHA-256 hash stored at rest, expires in 15 min, usedAt timestamp), invalidates older tokens and sessions, audit log entry.
- **Rate limiting**: global 50/60s, per-action 50/60s, API 900/60s; `proxy.ts` enforces host/origin/content-length.
- **CSRF**: HMAC-SHA256 of digest, `x-csrf` header on POST.
- **Session revocation**: revoke on logout, password/reset, deactivation, suspension, cancelArchive.
- **First-login password change**: enforced.
- **No cloud DB connection**: `lib/d1.ts` refuses non-loopback hosts.

### Authorization & RBAC
- Deny-by-default route map in `routePermissions.ts`.
- `can(user,page,action)` checks role, page permissions, module entitlement, block lists.
- `matchRule(p,routes)`, `actionForMethod(method)`.
- `tenantActor(r)` restricts to tenant identity; `platformActor(r)` requires platform session + MFA.
- `can(c.user,rule.page,action)` ensures super admin can only see platform APIs; tenants restricted to their own company.
- `enrollment`/`check` for setup flows.

### Application Protections
- **CSP**, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera/microphone/geolocation=()`.
- **Input sanitization**: `text()` validates email format, length, no control chars; `number()` numeric max; `money()` INR pattern; `validate` prevents mass assignment.
- **Request size cap**: ≤512 KB multipart; OCR page allowance 5000.
- **Error messages**: generic except internal details; no raw SQL/credentials exposed.
- **Cookie flags**: HttpOnly, SameSite=strict, Secure, path `/`, maxAge per role.
- **No secrets in browser/storage/logs**: tokens never written to DOM or audit output.

### Configuration & Dependencies
- `.env.local` contains only non-sensitive keys; no plaintext passwords printed.
- `NODE_TLS_REJECT_UNAUTHORIZED=0` in .env.
- Development server bound to loopback only; no LAN binding without auth.
- `storageRootPath()` guards against unsafe storage writes.

### Secret Handling
- Passwords hashed with bcrypt (rounds 10); reset tokens hashed separately.
- Reset tokens stored in `password_resets(id,userId,tokenHash,expiresAt)`.
- Sessions havehed at rest (`sessionVersion`).
- No hardcoded passwords; no AWS/Vercel credentials embedded.

## 3. Data Access Control

- **Tenant isolation**: `tenantDB(company.id,namespace)` resolves correct logical database; `tenantActor` restricts to tenant.
- **Cross-company leakage prevented** by routing rules and tenant resolver using immutable tenant ID.
- **Company-specific queries** filtered by `s.companyId=c.id`.

## 4. Session Lifecycle

- `issue(aud,actor,...)` creates session with digest, audience, expiry, verifies MFA.
- `session(r,aud)` reads/writes cookies, checks expiry, verifies MFA.
- `run(...)` transactional updates; rollback on error.
- `delete from sessions where ...` on logout/reset/deactivation.

## 5. Known Issues / Risks

- **Super Admin appearing in Company UI** — observed, not proven bug; needs investigation.
- **Brands route shows Categories/UOM** — routing issue; fix needed.
- **Multiple active sidebar links** — possible state bug; needs fix.
- **Blank company profile fields** — data migration gap; verify seed completed.
- **Module separation** — logic reviewed; may need refinement.
- **Empty dashboard data** — some views show zero without explanation; ensure empty states explicit.
- **No automated test suite** — only compile/lint/build gates; missing unit/integration/Playwright.

## 6. Recommendations

- Add Playwright end-to-end tests (unit, integration, concurrency, accessibility).
- Fix Brands/Categories/UOM routing.
- Investigate multiple active sidebar items.
- Verify company profile defaults populated.
- Run full build/test pyramid before production deploy.
- Review rate-limit tuning for high-volume periods.

---

*All findings based on local code inspection, HTTP probes, and safe read-only DB queries. No secrets or passwords included.*
