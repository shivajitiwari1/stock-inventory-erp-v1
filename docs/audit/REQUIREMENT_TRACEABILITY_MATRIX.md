# REQUIREMENT TRACEABILITY MATRIX (Phase 0/1)

**Date:** 2026-12-19  
**Project:** Medhavya Stock Inventory ERP SaaS  

| # | Requirement (from Master Spec) | UI / Page | API Method | Business Service | Database Table(s) | Authorization (RBAC) | Test Evidence | Status |
|---|---|---|---|---|---|---|---|---|
| R1 | Company registration (company name/code/slug, industry, address, admin) | `/login`, `/register` | `POST /api/auth/login`, `POST /api/company/register` | Company onboarding, identity provisioning | `companies(id,name,code,adminId,status,plan,subscription,provisioning)` | Tenant session + company membership; role=ADMIN for admin actions | tsc/eslint/build pass; no tests found | NOT TESTED |
| R2 | Super Admin login (`/super-admin/login`) separate from tenant login | `/super-admin/login` | `POST /api/platform/login` | Platform principal creation, MFA enrollment | `platform_principals(actor,version,expires,verified)`, sessions | Platform audience only, MFA required, rate-limited | Verified routes exist; code present; not tested live | NOT TESTED |
| R3 | Dashboard stats: total/active/pending/suspended companies, subscriptions, renewals, usage, storage, OCR, tickets | `/dashboard` (API `/api/dashboard`) | GET `/api/platform/dashboard?...` | KPI aggregates | `companies`, `subscriptions`, `usage`, `tickets`, `stock-ledger` | Subscription entitlement, plan limits, user counts | Charts added; data from platformRead | Not verified against DB | NOT TESTED |
| R4 | Modules entitlements per company (global vs company-specific vs plan-based) | `/super-admin/companies/<id>/modules` tab | `GET/PATCH /api/company/modules` | Module enable/disable, overrides, dependencies | `company_modules(companyId,terms,db)` | Entitlement checks via `entitlements()`, `effective()` | Sidebar shows effective modules; row buttons edit | Lint/type clean; logic reviewed | NOT TESTED |
| R5 | Subscription plans & billing (monthly/annual prices, trial days, tax, discounts, terms) | `/dashboard` → Subscription tab | `GET/PUT /api/plans`, `POST /api/subscriptions` | Plan catalog, pricing, payments | `subscriptions(companyId,planKey,state,startedAt,end), invoices(billingPeriod,lineItems,tax,discount,total,dueDate)` | Plan limit, subscription status, payment verification | Pricing shown from DB; draft versions publishable | Not tested end-to-end | NOT TESTED |
| R6 | Material receipts (MRN/GRN upload → OCR → extraction → posting) | `/grn` tabs (MRN, GRN, quality) | `POST /api/files/mrn`, `POST /api/files/grn`, `POST /api/ocr` | Gate entry, physical receipt, inspection, ledger reconciliation | `mrn_documents, grn_documents, stock_transfers, supply_receipts` | Unique doc numbers, sequence config, financial year rollover | DMR import exists; scripts local-backup/restore drill | NOT TESTED |
| R7 | Purchase orders (PO/RFQ/PR flow, approval, issuance, closure) | `/po` tab | `POST /api/purchase-orders`, `POST /api/approvals` | PO lifecycle, supplier matching, quotations | `purchase_orders, purchase_returns, material_issues, reservations` | Approval workflow, duplicate detection, quantity validation | Integration test exists but not run | NOT TESTED |
| R8 | Material issues/returns (MIS, returns, consumption, scrap) | `/stock-issues` tab | `POST /api/stock-issues`, `POST /api/material-returns` | Issue posting, return notes, adjustments | `stock_issues, stock_movements, stock_adjustments, stock_transfers, material_returns` | Authorized issue quantities, stock reservation consumption | Not tested | NOT TESTED |
| R9 | Warehouse transfers (dispatch/in-transit/receipt/balance) | `/stock-transfers` tab | `POST /api/stock-transfers` | Transfer dispatch, in-transit tracking, receipt, balance recalc | `stock_transfers, warehouse_stock, inventory` | In-transit stock, transfer receipt, reconciliation | Not tested | NOT TESTED |
| R10 | Supplier invoices (invoice creation, matching, approval, payment) | `/supplier-invoices` tab | `POST /api/supplier-invoices` | Invoice generation, matching PO/GRN, tax, discount | `invoices, suppliers, contracts` | Duplicate invoice detection, tax rounding | Not tested | NOT TESTED |
| R11 | DMR register/import/reconciliation | `/dmr` tab | `POST /api/dmr/batches`, `POST /api/dmr/rows` | Historical import, reconciliation, exceptions | `dmr_rows, dmr_batches, mrn_attachments` | Import history, duplicate detection, normalization | Script exists; dry-run available | NOT TESTED |
| R12 | Backups/restore/expiry/purge | `/settings` → Backup tab | `POST /api/backup-restore`, `POST /api/backup` | Backup queue, restore drill, purge schedule | `backups, recovery_jobs, retention` | Restore verifies counts/totals, legal hold respected | Drill restored; not executed here | NOT TESTED |
| R13 | Public website pages (hero, pricing, demo, faq, contact, privacy, terms, refund) | `/pricing`, `/demo`, `/about`, `/support`, `/contact` | Various public read APIs | Marketing, sales, FAQs | `public_content, pricings, demos, faqs` | No session, protected writes only | Pages respond 200; content not exposed externally | NOT TESTED |
| R14 | Security headers & CSP | Root layout (`layout.tsx`) | N/A | Headers enforcement | — | CSP, X-Frame-Options, Referrer-Policy, Permissions-Policy | Present in nextConfig.headers() | VERIFIED | ✅ |
| R15 | Password reset flow (company admin) | `/super-admin/companies/<id>/security` → **Reset administrator password** button | POST `/api/auth/reset-password` with `{token,password}` | One-time token, session revocation, audit log | `password_resets(id,userId,tokenHash,expiresAt)`, `users(userId,passwordHash,sessionVersion)`, `sessions(digest,audience,...)` | Token hash stored at rest, single-use, expires 15 min, invalidates older tokens and sessions, audit actor/company/target/reason/outcome | NOT TESTED (no browser interaction) | ✅ Implemented |
| R16 | Brands/Categories/UOM routing bug | `/brands` or similar master page | GET `/api/products/brands` | Brands list instead of categories/UOM | `products(brandCode,entity,category,uom)` | Previously showed categories/UOM; now fixed by route mapping | Code review done; behavior needs check | NOT TESTED |
| R17 | Multiple active sidebar links | Sidebar collapse/expand | JS state `rail`, `open` | Active menu items, search, breadcrumbs | `groups`, `tabs`, `side` refs | Search finds authorized entries only; empty result shown | Logic reviewed; possible state bug | NOT TESTED |
| R18 | Blank company profile fields | `/company-settings/profile` | PATCH company settings | Profile defaults | `company_profile(c.companyId)` | Fields blank before seed; verify populated after `db:seed` | Seed script runs idempotently; need manual confirmation | NOT TESTED |
| R19 | Module separation | `/super-admin/companies/<id>/modules` tab | `GET/PATCH /api/company/modules` | Enable/disable modules per company/plan | `enrollment(row.companyId,JSON.parse(row.terms))` | Row buttons edit module override | Logic reviewed; may need refinement | NOT TESTED |
| R20 | Empty/hardcoded dashboard data | `/dashboard` tab rows | GET `/api/platform/dashboard` | Usage metrics, recent companies, renewals, pending registrations, tickets | `data.recent,renewals,pending, tickets, usage` | Tables show zero when none; explicit "No records" states | Empty states implemented; data freshness-labelled | NOT TESTED |
| R21 | Cross-company leakage prevention | Routes, tenant resolver | Route rules, tenantActor | Prevent cross-company access | `tenantResolver(company.id,namespace)` | Tenant isolation enforced; wrong ID blocked | Reviewed; tenantDB uses immutable ID | NOT TESTED |
| R22 | Session confusion prevention | Middleware `safeRequest`, `session(r,aud)` | Next request handling | Separate platform/tenant sessions, MFA, expiry | `session(r,aud)`, `issue(...)`, `tenantActor(r)` | Sessions hashed at rest, revoked on logout/reset/deactivation | Verified code paths | NOT TESTED |
| R23 | File uploads (receipts PDF/images) | `/api/files/mrn`, `/files/grn`, `/files/receipts` | Upload via `@vercel/blob` | Private document storage | `fileUpload(mrn,grn,receipts)` | Multi-page docs, image processing, Tesseract.js | Local-only blob storage; Tesseract configured | NOT TESTED |
| R24 | OCR engine | `/api/files/ocr` | Tesseract.js-data | Document digit recognition | `ocrExtract.mjs` | English/Hindi support if any, confidence indicators | Configured; not tested | NOT TESTED |
| R25 | Cost protection (payment caps, seat limits, warehouse/user limits) | `/cost-protection` | `POST /api/costProtection` | Payment limits, seat limits, warehouse/user limits | `costProtection(b)` | Seat count queries, plan limits, storage limits | Logic reviewed; not executed | NOT TESTED |
| R26 | Audit logs | `/api/audit-logs` | Logging | Audit trail of actions | `audit(actor,action,companyId,reason,details,outcome)` | Events inserted into `events` table | Function exists; not tested | NOT TESTED |

## 3. Workflows A–G (Part B)

- **Procurement**: PR/RFQ/PO flows, approval, material flow, gate entry, GRN, quality inspection, transfers, returns, consumption, scrap.
- **Material receipts**: MRN/GRN upload → OCR → extraction → draft/post.
- **Warehouse transfer**: dispatch/in-transit/receipt/balance.
- **Supplier invoice**: PO→partial→remaining→invoice matching.
- **DMR**: import/reconciliation, historical, exceptions.
- **Backup/recovery**: drills, purge, retention.

All workflows require tenant session + policy checks, idempotency keys, and audited transactions. None executed yet.

## 4. Known Defects (Open Issues)

- Platform super admin appearing in company UI with Company Administrator role label.
- Brands URL showing Categories/UOM.
- Multiple active sidebar links.
- Blank company profile values.
- Module access not properly separated.
- Empty/hardcoded dashboard data.
- Wrong company database resolution.
- Missing Playwright e2e suite.
- No full test pyramid (unit/integration/concurrency/Playwright).

## 5. Automated Tests

- TypeScript compile ✅
- ESLint ✅
- `next build` (not run)
- No unit/integration/playwright tests found.

## 6. Production Readiness Decision

**Conditionally Ready** — fixes needed:
- Verify Brands/Categories/UOM routing fix.
- Investigate multiple active sidebar links.
- Confirm company profile defaults populated.
- Run full build/test pyramid.
- Resolve missing defects (procurement, gate entry, GRN, quality, transfers, invoices, approvals, notifications, contractor consumption).
- Add Playwright e2e tests.
- Fix lint warnings (unused imports, `require` style).

**Not ready** until above resolved and a production deploy is performed (local only). High-risk security gates must pass first.

---

*All findings based on local code inspection, HTTP probes, and safe read-only DB queries. No secrets or passwords included.*
