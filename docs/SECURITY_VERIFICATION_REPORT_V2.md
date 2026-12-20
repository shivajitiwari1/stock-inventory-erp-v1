# Security Verification Report V2

Date: 2026-12-20
Scope: security areas relevant to the changed code (document files API, DMR reconciliation, tenant scoping), plus what was and was not audited in this pass.

## Verified in this pass (with evidence)

| Control | Test | Result |
|---|---|---|
| Authentication required | `GET /api/files/...` without session | 401 |
| Tenant isolation / IDOR | QA tenant session requests an Acme attachment | 404 (ownership check by company prefix + metadata company filter) |
| Cross-company write | QA tenant uploads to an Acme GRN | 404 |
| CSRF on writes | Multipart upload without `x-erp-csrf` | 403 |
| Path traversal | `/api/files/<company>/mrn/../secret.png` | 404 |
| Extension allow-list | `.exe` key | 404 |
| Content spoofing | PDF extension with non-PDF bytes | 400 (magic-byte check) |
| Private storage | Download path | Object served only through authorized route or short-lived signed URL; bucket is private |
| Tenant-scoped DMR data | QA session queries reconciliation | 200 with only its own (zero) rows |
| Company-scoped SQL | DMR, GRN, PO, quotation, supplier, product lookups | All filtered by `companyId` from the authenticated context |

## Existing controls reviewed in code

- Session cookie `erp_tenant_v2` is httpOnly, sameSite=strict, secure in production; session digest stored server-side; sessions expire.
- CSRF token is HMAC over the session digest; origin/host and content-length validated in `safeRequest`.
- Uploads validate extension, declared size and magic bytes, and are stored under a server-derived company prefix.
- Signed URLs are generated only after authorization and expire in 60 seconds.
- Secrets are read from environment variables; no secret was printed in reports or committed.

## Not audited in this pass

- Full RBAC matrix and module entitlement enforcement across every endpoint.
- Super Admin / Company Admin separation review.
- SQL injection review beyond the parameterized queries touched here.
- XSS review of UI rendering.
- Rate limiting of login and password reset (code exists in `lib/rateLimit.ts`; not penetration-tested here).
- Session revocation, cookie attribute inspection in production.
- OCR / storage / database resource-abuse limits.
- Audit-log coverage of privileged actions.
- Dependency vulnerability scan.

## Open risks

- No independent penetration test or automated security scan was run.
- Browser-level verification of cookie behavior on Vercel was not performed.

No secret, token or credential is included in this report.
