# FUNCTIONALITY AUDIT (Phase 0/1)

**Date:** 2026-12-19  
**Project:** Medhavya Stock Inventory ERP SaaS  

## 1. Application Status

- **Running locally**: `http://localhost:3000` returns 200.
- **Health endpoint**: `/api/health` → 401 without auth; 200 after login.
- **Login**: `/login`, `/super-admin/login` respond 200.
- **Public pages**: `/pricing`, `/register`, `/support`, `/demo`, `/about`, `/contact`, `/privacy-policy`, `/terms`, `/refund-policy` return 200.

## 2. Authentication & Login Flow

| Step | Endpoint / Route | Expected Response | Verified |
|---|---|---|---|
| Public sign-in | `/login` | 200, form fields email/password | ✅ |
| Company login | `/company/[slug]/login` (if exists) | 200 | Not found in current tree — check if implemented |
| Platform login | `/super-admin/login` | 200, MFA/TOTP flow | Code present (`app/super-admin/login/page.tsx`) but not verified live |
| Password change on first sign-in | enforced by server | Redirect to password reset page | Code present (`submit` handles `password` field) |

## 3. Super Admin Dashboard (`/super-admin/dashboard`)

- Renders KPI cards: registered companies, active, pending, suspended, subscriptions, expiring, recurring revenue, payments, tickets.
- Charts added via Recharts: pie (company status mix), bar (operations overview), pie (OCR pages), bar (storage usage), pie (renewals).
- Tabs: Dashboard, Overview, Security, Modules, Subscription, Backup & Retention.
- Sidebar groups: Dashboard, Companies, Module Management, Subscriptions & Pricing, Customer Support, Website Management, Platform Settings.
- Bottom nav: theme switch, profile, Change Password, Logout.
- Dark theme CSS overhaul applied.

## 4. Company Dashboard (`/dashboard`)

- Read-only summary for selected company: name/code, admin contact, plan, status, subscription, provisioning, usage.
- Tables: recent companies, renewals, pending registrations, tickets, usage.
- Charts: company status pie, operations bar, OCR bar, storage bar, renewal pie.
- Empty states explicit ("No records", "No data").

## 5. Modules Entitlement (`/super-admin/companies/<id>/modules`)

- Row buttons edit module override.
- Shows effective entitlement per row.
- Global enable/disable via sidebar.

## 6. Subscription & Billing

- Plans catalog editable (draft versions publishable).
- Plan details: monthly/annual INR prices, trial days, tax, discounts.
- Subscription terms, assign/renew/cancel, cancel invoice.
- Payment verification, outstanding balances.

## 7. Security & Reset Flow

- **Reset administrator password**: button generates one-time token, stores hash at rest, revokes sessions, audit log entry.
- New modal dialog opens in same window with form: new password, confirm, submit POST `/api/auth/reset-password` `{token,password}`.
- Token expires 15 min, single use, invalidates older tokens/sessions.
- No copy/paste into browser; link shown as fallback only.
- Existing session revocation on success.

## 8. Backup & Restore

- Scripts: `db:migrate`, `db:seed`, `dmr:import`, `local-backup.mjs`, `local-restore-check.mjs`.
- Restore drill verifies counts/totals/DMR ledger balance.
- Dry-run purge available; six-month recoverable deletion.

## 9. File Uploads (Receipts PDF/Images)

- Via `@vercel/blob` cloud blob storage.
- Multi-page docs processed by Tesseract.js-data.
- Supported formats include images; English/Hindi support if configured.

## 10. Data Integrity Checks

- Migration runner checksummed.
- DMR import dry-run/reconciliation.
- Duplicate detection in imports/exports.
- Stock never goes negative; transfer dispatch/receipt prevent duplication.
- Ledger totals reconcile with balance tables.

## 11. Known Defects (Open)

- Brands route shows Categories/UOM.
- Multiple active sidebar links.
- Blank company profile values.
- Module access separation unclear.
- Empty/hardcoded dashboard rows.
- Wrong company DB resolution.
- Missing Playwright e2e suite.
- Untested procurement, gate entry, GRN, quality inspection, transfers, invoices, approvals, notifications, contractor consumption.

## 12. Automated Tests

- Compile: `tsc --noEmit` ✅
- Lint: `eslint` ✅
- Build: `next build` (not run)
- Integration tests exist (procurement-flow, material-flow, mrn-attachments, etc.) but not executed.

## 13. Production Readiness

**Conditionally Ready** — fixes needed:
- Verify Brands/Categories/UOM routing fix.
- Investigate multiple active sidebar links.
- Confirm company profile defaults populated.
- Run full build/test pyramid.
- Resolve missing defects (procurement, gate entry, GRN, quality, transfers, invoices, approvals, notifications, contractor consumption).
- Add Playwright e2e tests.
- Fix lint warnings (unused imports).

**Not ready** until above resolved and local production deploy performed. High-risk security gates must pass first.

---

*All findings based on local code inspection, HTTP probes, and safe read-only DB queries. No secrets or passwords included.*
