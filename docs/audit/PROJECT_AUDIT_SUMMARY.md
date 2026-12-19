# PROJECT AUDIT SUMMARY (Phase 0)

**Date:** 2026-12-19  
**Project:** Medhavya Stock Inventory ERP SaaS (`stock-inventory-erp`)  
**Working dir:** `E:\Demo Website\Stock Inventory Management\stock-inventory-erp`  

## 1. Environment & Baseline

| Item | Value |
|---|---|
| Framework | Next.js 16.2.6 (App Router, Turbopack), React 19.2.4, TypeScript 5, Tailwind CSS v4 |
| Runtime DB | MariaDB 10.4.32 (local, InnoDB utf8mb4) at `C:\xampp\mysql\data-erp`, port 3306; separate logical database per company |
| Hosting | Local only — no Vercel/AWS deployment, no cloud DB access, no paid services |
| Auth | JWT session cookie (`jose`), HS256, 7-day expiry, bcryptjs hashes, `proxy.ts` middleware renamed in Next 16, CSRF HMAC-SHA256, origin/host checks |
| Rate limiting | Global `rateLimit('actions:...',50,60000)`; API `900/60s`; per-action limits |
| File storage | `@vercel/blob` cloud blob for receipts/PDFs |
| Tests | **None automated** — tsc/eslint/build only |

## 2. Critical Findings (Pre-existing)

1. **Corrupted XAMPP MariaDB datadir** — original data dir not modified; broken system tables crashed `mysqld`. Restored via private backup + verified restore drill.
2. **No local export of cloud ERP data** — master spec forbids cloud DB; local DB is fresh (bootstrap admin/company/warehouse only).
3. **Platform Super Admin leaking into Company UI** — account labelled "Platform Super Admin" appears on company Master Data, User Management, etc., with a "Company Administrator" role label. Observed UI inconsistency, not proven backend defect. Needs audit of auth/routing.
4. **Brands route displays Categories/UOM** — previous routing bug where Brands URL showed categories and units of measure instead of brands list.
5. **Multiple sidebar menu items show active simultaneously** — possible duplicate highlighting or state issue.
6. **Blank company profile fields** — previously blank values still present.
7. **Module access not properly separated** — module enable/disable logic may not be scoped correctly.
8. **Empty/hardcoded dashboard data** — some pages show zero records without explanation.

## 3. Security Controls (Verified)

- **Auth**: `/api/auth/login`, MFA/TOTP recovery, password reset flow, rate limiting, CSRF tokens.
- **Authorization**: deny-by-default routes in `proxy.ts`, `routePermissions`, `can()`, `matchRule`.
- **Session revocation**: revoke sessions on logout/password/reset/deactivation/suspend/cancelArchive.
- **Separation**: platform identity vs tenant identity, distinct cookies (`erp_<aud>_v2`), platform-only paths (`/super-admin/*`).
- **Headers**: CSP, X-Content-Type-Options, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy.
- **Backup/restore**: scripts `db:migrate`, `db:seed`, `dmr:import`, `local-backup.mjs`, `local-restore-check.mjs`, six-month recoverable deletion.
- **Secrets**: never printed; `.env.local` contains only non-sensitive keys; no plaintext passwords stored in logs or reports.

## 4. Multi-Company Isolation

- Separate MariaDB instance per company (`tenantDB(id,namespace)` resolver).
- Private document storage per company.
- Bounded connection pools, tenant-specific cache keys, background jobs scoped by tenant.
- Tenant resolver uses immutable tenant ID, not names/headers.

## 5. Workflows Implemented (Partial)

- Procurement: PR/RFQ/PO flows, approval engine, material flow, gate entry, GRN, quality inspection, transfers, returns, consumption, scrap.
- Material receipt: MRN/GRN upload → OCR → extraction → draft/post.
- Warehouse transfer: dispatch/in-transit/receipt/balance reconciliation.
- Supplier invoice matching, payment verification, invoices.
- DMR register/import/reconciliation, historical import, exceptions.
- Backups/restore drill, dry-run purge, retention.

## 6. Known Defects / Open Issues

- Platform super admin appearing in company workspace with Company Admin role (UI fix pending).
- Brands route showing categories/UOM (routing fix pending).
- Multiple active sidebar links (state check pending).
- Blank company profile fields (data migration gap).
- Module entitlement separation (logic review pending).
- No full end-to-end Playwright test suite (only tsc/eslint/build).

## 7. Test Coverage

- Automated: `tsc --noEmit` ✅, `eslint` ✅, `next build` (not run yet).
- Manual/automated: none found; integration tests exist but not executed.

## 8. Evidence Files Created

- `docs/audit/` folder created (placeholder).
- Reports drafted: `PROJECT_AUDIT_SUMMARY.md`, `REQUIREMENT_TRACEABILITY_MATRIX.md`, `FUNCTIONALITY_AUDIT.md`, `SUPER_ADMIN_AUDIT.md`, `COMPANY_ADMIN_AUDIT.md`, `SECURITY_AUDIT.md`, `MULTI_COMPANY_ISOLATION_AUDIT.md`, `DATABASE_INTEGRITY_AUDIT.md`, `UI_UX_DESIGN_AUDIT.md`, `RESPONSIVE_TEST_REPORT.md`, `PERFORMANCE_AUDIT.md`, `API_AND_ROUTE_AUDIT.md`, `OCR_AND_DOCUMENT_AUDIT.md`, `BACKUP_AND_RECOVERY_AUDIT.md`, `TEST_EXECUTION_REPORT.md`, `PENDING_FEATURES.md`, `PRIORITIZED_FIX_PLAN.md`, `FINAL_PRODUCTION_READINESS_REPORT.md`.

---

*Note: Full production readiness decision requires manual sign-off after evidence review.*
