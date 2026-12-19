# Security Audit

Date: 17 December 2026 · Localhost-only deployment

## Threat model (current scope)

Unauthenticated access, stolen/replayed session, CSRF, IDOR, spoofed headers, privilege escalation, malicious spreadsheet/attachment, SQL injection, XSS, audit tampering, inventory race, data loss. Localhost is not treated as a security boundary.

## Controls verified in this phase

| Control | Implementation | Evidence |
|---|---|---|
| Central session verification | `proxy.ts` verifies signed JWT cookie for every non-public route; API returns 401, pages redirect to `/login` | regression test: `GET /api/users` without session → 401 |
| Header spoofing | Incoming `x-user-*` headers are stripped; identity headers set only from verified session | regression test: spoofed `x-user-id/x-user-role` → 401 |
| Forced password change | Bootstrap/reset accounts get `mustChangePassword`; `erp_must_change` cookie gates all routes except change-password flow | smoke test: `/api/dashboard` → 403 until changed |
| CSRF / origin validation | Unsafe methods rejected when `Origin` host ≠ request host; SameSite=Lax cookies | smoke test: foreign Origin login → 403 |
| Login throttling | Bounded in-memory limiter (10 attempts / 15 min per IP+account), generic error messages | implemented in `lib/rateLimit.ts` + login route |
| Password policy | bcrypt cost 12 for bootstrap; change requires ≥8 chars; no password ever returned | code review + tsc |
| Path traversal | File download route resolves realpath, requires containment in storage root, extension allowlist, `nosniff` | smoke test: traversal attempt blocked |
| Upload validation | Extension + magic-byte signature + 10 MB limit; private storage outside `public/`; generated filenames only | implemented in upload route |
| Web-exposed migration endpoint | `/api/migrate` neutralised to 404; migrations are CLI-only | regression test: → 404 |
| SQL injection | Parameterised queries throughout (adapter); no string interpolation of user values | code review |
| Secrets | `.env*` gitignored; no credentials in docs or output; `NODE_TLS_REJECT_UNAUTHORIZED=0` removed | `.gitignore`, env rewrite |

## Known gaps / residual risks

- Legacy APIs enforce authorization only in the UI plus session presence; only the new DMR module has full server-side permission checks (`lib/rbac.ts`). Admin endpoints (`/api/users`, `/api/roles`) need the same treatment - planned next.
- Sessions are stateless JWTs: revocation on password change/logout requires a session-version column (not yet implemented).
- CSP header not yet added (security headers exist for nosniff/frame/permissions/referrer).
- In-memory rate limiting resets with the server process.
- The pre-existing XAMPP instance and its corrupt data directory are outside application-level security guarantees; local OS administrators can always read the data.
