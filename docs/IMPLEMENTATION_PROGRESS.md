# Implementation Progress

Updated: 17 December 2026 · Legend: **✅ implemented & tested** · 🟡 in progress · ⬜ not started · ⛔ blocked

## Phase A - Audit, environment, local DB/storage migration, backup

| Item | Status | Evidence |
|---|---|---|
| Baseline audit | ✅ | `docs/CURRENT_SYSTEM_AUDIT.md` (33 tables in `stock_inventory_erp`, migrations 0001-0005 applied) |
| Git checkpoint + project backup | ✅ | refs `phase-a-20261217-150408`, `phase-b-20261217-171553`; DB dump `backups/db-b-20261217-171553.sql` |
| Local MariaDB instance | ✅ | MariaDB 10.4.32, DB `stock_inventory_erp`, separate datadir `C:\xampp\mysql\data-erp`, loopback-only |
| MySQL adapter (pool, transactions, deadlock retry, localhost guard) | ✅ | `lib/d1.ts`; `tsc` pass; API regression 23/23 |
| Versioned migrations with checksums + lock | ✅ | `database/migrations/0001..0005`, `scripts/local-migrate.mjs` (runs as `erp_migrator`) |
| Bootstrap seed (company, roles, warehouse, Super Admin, must-change flag) | ✅ | `scripts/local-seed.mjs` |
| Forced first-login password change | ✅ | `/change-password` page; `/api/dashboard` returns 403 until changed |
| Private local file storage + authorized download | ✅ | `storage/` (gitignored) + `/api/files/[...path]` (traversal blocked) |
| Remove cloud runtime config | ✅ | Neon URL, Cloudflare tokens, Vercel blob/oidc tokens and `NODE_TLS_REJECT_UNAUTHORIZED` removed from `.env*`; originals preserved only in private backup |
| Backup + restore drill | ✅ | `backups/db-*.sql` restored into scratch DB; counts matched; scratch DB dropped |
| Database security | ✅ | root password protected; least-privilege `erp_app` (DDL/GRANT denied - verified), `erp_migrator`, `erp_backup`; phpMyAdmin config synced |
| Loopback-only exposure | ✅ | MariaDB 127.0.0.1:3306, Apache `Listen 127.0.0.1:80`, Next `-H 127.0.0.1` |
| Pre-existing XAMPP datadir corruption | ⛔ documented | Cannot start without crash; left untouched, backed up. |
| Historical cloud data migration | ⛔ prohibited | No local export exists; cloud DB was never contacted. |

## Phase B - Security, sessions, RBAC, company isolation

| Item | Status | Evidence |
|---|---|---|
| Session verification in proxy | ✅ | 401 without session |
| Forced password change gate | ✅ | 403 until changed |
| Origin/CSRF validation for unsafe methods | ✅ | foreign Origin → 403 |
| Header spoofing protection | ✅ | spoofed `x-user-*` → 401 |
| Login throttling + generic errors | ✅ | `lib/rateLimit.ts` |
| Session rotation on password change | ✅ | new JWT issued, must-change cookie cleared; verified by API test and Playwright E2E (login → forced change → dashboard) |
| Server-side RBAC helper (`getAuthUser`, `can`, `requirePermission`) | ✅ | `lib/rbac.ts`, used by DMR APIs |
| Server-side RBAC on all APIs | ✅ | central deny-by-default map in `proxy.ts` (`lib/routePermissions.ts`) + per-handler checks; 17/17 security tests (`tests/security/rbac-isolation.mjs`) |
| Company isolation (new modules) | ✅ | company always from membership; cross-company MREQ read → 404, DMR rows scoped (isolation bug found and fixed) |
| Session revocation | ✅ | `sessionVersion` in JWT vs DB; logout/password change bump it; old token → 401 verified |
| Immediate deactivation/permission enforcement | ✅ | fresh DB read per request; tests pass |
| Server-side RBAC inventory doc | ✅ | `docs/RBAC_MATRIX.md` + `docs/SECURITY_VERIFICATION_REPORT.md` |
| Legacy table row-level company scoping | ✅ | All legacy resources scoped to membership company: products, warehouses, inventory, suppliers, contractors (+history), stock-movements, stock-issues, stock-transfers, supply-receipts, users, roles, notifications, audit-logs. Stock mutation paths route through the central engine. Privilege-escalation holes closed (self-promotion, last-admin delete, forged audit/dismiss entries). |
| CSP header | ⬜ | planned |

## Phase C - Master data + DMR register/reconciliation
| Item | Status | Evidence |
|---|---|---|
| DMR staging schema (batches/rows/exceptions/mapping/links) | ✅ | migration 0002 |
| DMR import CLI (validation, dedupe flagging, financial reconciliation, private file copy) | ✅ | 1,889 lines, 2,232 exceptions; idempotent re-run refused |
| DMR Register UI + API (filters, pagination, drilldown) | ✅ | `/dmr`, `/api/dmr/rows` (total 1889 verified) |
| DMR Reconciliation UI + API (summary, filters, resolve) | ✅ | `/dmr/reconciliation`, `/api/dmr/exceptions` (PATCH resolve verified then reverted) |
| Master data modules (categories, UOM) | ✅ | `database/migrations/0007_masters.sql`; `/admin/masters` UI; `/api/masters/{categories,uoms}` with allowlisted entities, duplicate prevention, soft archive; **11/11 integration tests** (CRUD, 409 duplicates, cross-company 404, staff 403). Remaining masters (branches, departments, projects, brands, bins, tax, terms, reason codes) ⬜ |

## Phase D - Procurement & material documents

Shared engines (migration 0003):
| Item | Status | Evidence |
|---|---|---|
| Atomic stock posting service (locks, idempotency, non-negative buckets, ledger) | ✅ | `services/stockService.ts`; 15/15 concurrency tests incl. 2 parallel issues from 100 → exactly one succeeds, never negative, balance=ledger |
| Document sequence allocation | ✅ | `services/sequenceService.ts`; 20 concurrent allocations → all unique |
| Maker–checker approval engine | ✅ | `services/approvalService.ts`; self-approval 403, double approval 409 verified |
| MREQ / PO / GRN document tables | ✅ | schema applied (migration 0003) |
| Gate Entry | ✅ | `gate_entries` (migration 0009), `/gate-entry` UI, `/api/gate-entries` (+`[id]` exit/cancel); no stock impact; **9/9 integration checks** (generated GE number, exit-once 409, cross-company 404, staff 403) |
| MRN (Material Received Note) | ✅ | MRN number allocated per receipt on the SAME GRN transaction (no duplicate posting), MRN fields (mrnDate, billDate, store entry, project name/address), A4 MRN print template (`/grn/[id]/mrn`) with Store Manager / Project Manager / GM Project signatures, private multi-attachment upload (JPG/PNG/WEBP/PDF with magic-byte validation, SHA-256 dedupe, company ownership on download); **11/11 security tests** (`tests/integration/mrn-attachments.mjs`) |
| Local OCR extraction | ⛔ documented | No local OCR engine (Tesseract/PaddleOCR) is installed in this environment; manual entry workflow is fully functional - OCR can be plugged in later without changing the data model |
| MREQ module (API + UI, maker–checker) | ✅ | `/mreq` page; create → submit → self-approve 403 → checker approve → double approve 409 |
| PO module (API) | ✅ | create → submit → approve → issue verified over HTTP |
| GRN module (API, atomic posting) | ✅ | over-receipt 409; posted; double post 409; concurrent post exactly one wins; inventory 35 available / 3 damaged, ledger matches, PO counters + status updated |
| GRN / PO UI pages | ✅ | `/po` (list, create, approve/issue, receipt tracking, linked GRNs) and `/grn` (list, create against PO with preloaded lines, accepted/rejected/damaged, post-to-stock). Both pages 200; 24/24 integration checks re-passed after central RBAC.

Integration evidence: `tests/integration/procurement-flow.mjs` - **24/24 checks passed** against the running app + real MariaDB.

MREQ reservations (stock reservation) ⬜ · PR ✅ (`/pr` UI + APIs, maker-checker, company-scoped; 10/10 integration checks) · RFQ/quotation ⬜ · Gate entry ⬜ · Quality inspection ⬜ · MIS ⬜ · Material return ⬜ · Consumption ⬜ · Approval UI ✅ (`/approvals` inbox with approve/reject, company-scoped; 7/7 integration checks) · Document sequences UI ✅ (`/admin/sequences`: prefix/width config, preview, audit; 9/9 integration checks)

## Phase E - Warehouse operations, reports, exports

Transfer upgrade (in-transit) ⬜ · Purchase return ⬜ · Physical count ⬜ · Adjustments/damage/loss/scrap ⬜ · Supplier invoice tracking ⬜ · Weighted-average costing ⬜ · Reports ⬜ · PDF/Excel exports ⬜ · Notification worker ⬜ · Backup UI ⬜

## Phase F - Final gates

Backup management ✅ (`scripts/local-backup.mjs`: DB dump + private files + manifest with SHA-256 checksums, retention; `scripts/local-restore-check.mjs`: scratch-DB restore drill **10/10 PASS** - checksum, attachment integrity, table/row counts, DMR bill total, ledger balance) · Local startup/shutdown ✅ (`scripts/erp-control.ps1 start|stop|status` - verified app responds on localhost). Notification worker ✅ (`scripts/notification-worker.mjs`: low/out-of-stock, overdue PO, stale approvals; idempotent deterministic IDs + MySQL named lock; **6/6 tests** incl. concurrent runs). Backup management UI ⬜ · MariaDB LTS upgrade plan execution ⬜.

| Gate | Status | Evidence |
|---|---|---|
| `npx tsc --noEmit` | ✅ | exit 0 |
| `npx eslint` (new/touched files) | ✅ | exit 0 |
| `npm run build` | ✅ | production build succeeded |
| `npm start` on localhost | ✅ | http://localhost:3000 → `/login` 200 |
| API regression (existing modules) | ✅ | 23/23 checks |
| DMR import acceptance numbers | ✅ | see `docs/DMR_WORKBOOK_AUDIT.md` |
| Security negative tests | ✅ | 401/403/404 checks listed in acceptance report |
| Unit/integration/concurrency/Playwright suites | 🟡 | concurrency engine suite 15/15 ✅; Playwright E2E for login → forced password change → redirect ✅; broader suites not written yet |
| Full ERP module acceptance | ⬜ | production modules not built yet |

## Phase G - Navigation, master data completion, health/ledger/approval views

| Item | Status | Evidence |
|---|---|---|
| Grouped collapsible sidebar (9 groups, 45 items, search, RBAC-filtered, desktop w-72) | ✅ | `components/Sidebar.tsx`; chevron groups matching supplied layout; collapsed rail shows icon-only flat list; `npm run build` pass |
| Migration 0012 - branches, projects, departments, brands, tax_rates, payment_terms, reason_codes | ✅ | `database/migrations/0012_master_data_complete.sql` applied to `stock_inventory_erp` via `npm run db:migrate` |
| Masters API extended to 9 entities with shared validation (`parseMasterField`) | ✅ | `app/api/masters/[entity]/route.ts` + `[id]/route.ts`; duplicate 409, soft archive, company scoped |
| Master CRUD UI + pages `/uoms`, `/projects`, `/departments`, `/companies` | ✅ | `components/MasterCrud.tsx`; reusable table with inline edit + archive |
| System health `/api/health` + `/health` page | ✅ | DB check, storage check, migration count, data overview; admin-gated (`settings:view`) |
| Stock ledger `/api/stock-ledger` + `/stock-ledger` page | ✅ | Read-only immutable ledger, filters (warehouse, bucket, source, date), pagination, company scoped |
| Approval views `/pending-approvals`, `/approval-history` + `DECIDED`/`docType` API filters | ✅ | `components/ApprovalList.tsx`; reuses maker-checker engine data |
| Central route permission map updated for new APIs/pages | ✅ | `lib/routePermissions.ts` (deny-by-default retained) |
| RFQ module (API + UI, maker-checker) | ✅ | Migration 0013; `/rfq` page; create from PR or manual lines → submit → self-approve 403 → checker approve; no stock impact |
| Supplier Quotations (API + UI) | ✅ | `/quotations` page; quotation against RFQ with rate/tax per line; server-computed totals; submit → select winner (rejects others); no stock impact |
| Quotation Comparison (API + UI) | ✅ | `/quotation-comparison` page; per-line rate matrix with lowest offer highlighted; read-only (no PO/stock side effects) |
| Stock Adjustment (API + UI, central engine) | ✅ | Migration 0014; `/stock-adjustment` page; every line posted via `postStockEvent` in one transaction; negative balance rejected 409; ledger = balance verified |
| Scrap Management (API + UI) | ✅ | `/scrap-management` page; moves AVAILABLE → DAMAGED/LOST with two balanced ledger lines, separate `SCR` sequence |
| MRN register page | ✅ | `/mrn` lists receipts with allocated MRN + print links (same transaction as GRN) |
| Upload Physical Receipt page | ✅ | `/upload-receipt`; category-tagged uploads, inline image/PDF preview with zoom/rotate, authorized download |
| Menu hides unbuilt modules (no 404 links) | ✅ | `built: false` flag in sidebar; entries reappear as modules land |
| RFQ + adjustment integration test | ✅ | `tests/integration/rfq-adjustment-flow.mjs` - **17/17 passed** (RFQ approve chain, quotation select, comparison, +10 adjustment, 409 below zero, scrap bucket move, ledger reconciliation, 401 anon) |
| Masters regression after API refactor | ✅ | `tests/integration/masters.mjs` - **11/11 passed** |
| Material Reservation (API + UI, central engine) | ✅ | Migration 0015; `/reservations`; AVAILABLE→RESERVED atomically; idempotent release back to AVAILABLE; second release 409 |
| Material Return Note MRTN (API + UI) | ✅ | `/material-return`; usable→AVAILABLE, damaged→DAMAGED, scrap→LOST; linked issue return cannot exceed issued quantity; `returnedQty` incremented |
| Physical Stock Verification (API + UI) | ✅ | `/physical-verification`; snapshot count → counted qty/variance → submit → self-approve 403 → checker approve → post only variances via stock engine; double post 409 |
| Material Consumption register | ✅ | `/consumption`; issued/returned/consumed per contractor+material from MIS data; read-only; totals labelled as mixed-unit line sums |
| Material flow integration test | ✅ | `tests/integration/material-flow.mjs` - **20/20 passed** (reserve/release, return, full count lifecycle, ledger reconciliation, double-action guards) |
| Purchase Return (API + UI) | ✅ | Migration 0016; `/purchase-return`; GRN-linked return capped at accepted − returned; stock deducted via engine |
| Supplier Invoices + PO-GRN-Invoice matching (API + UI) | ✅ | `/supplier-invoices`; server-computed totals; match flags QTY_OVER_GRN / RATE_DIFF / NO_GRN; DRAFT→SUBMITTED→APPROVED→PAID; self-approval blocked; no stock effect |
| Quality Inspection (API + UI) | ✅ | Migration 0016; `/quality-inspection`; partitions vs received qty validated; submit/approve; never posts stock |
| SaaS platform layer (companies/plans/modules/subscriptions) | ✅ | Migration 0017; `/company-settings` company management (activate/suspend/plan/module toggles/subscription records); `/api/admin/companies`; Admin-only |
| Roles & Permissions admin UI | ✅ | `/admin/roles` over existing `/api/roles`; module × action matrix; admin roles flagged read-only |
| Backup & Restore page | ✅ | `/backup-restore` + `/api/admin/backups` (read-only listing; no shell from web) |
| Cost protection engine (rate limits, semaphores, thresholds) | ✅ | Migration 0018 `app_settings`; `lib/costProtection.ts`; proxy enforces global/company/user/IP limits (429 + Retry-After) |
| Super Admin Cost Protection dashboard | ✅ | `/admin/cost-protection` + `/api/admin/metrics` + `/api/admin/cost-settings`; local metrics only, provider billing explicitly disconnected |
| Cost protection tests | ✅ | `tests/security/cost-protection.mjs` - **10/10 passed** (429 + Retry-After, per-user isolation, no-store, pageSize cap, emergency restrict on/off, quota validation, local metrics) |
| RBAC/isolation regression after proxy changes | ✅ | `tests/security/rbac-isolation.mjs` - **27/27 passed** |
| Super Admin account | ✅ | `shivajitiwari@gmail.com` provisioned as ADMIN on company_medhavya (bcrypt cost 12; password never stored in files or reports) |
| Dashboard statistics upgrade + company scoping | ✅ | `lib/dashboard.ts` now company-scoped from the verified session (was a cross-company leak in legacy code - fixed); adds ERP stats: pending approvals, open POs, posted GRNs, approved invoice value, open MREQs, PRs, pending invoices, open counts, historical DMR strip (lines/MRNs/bill total, labelled not live stock) |
| Seven register report pages + analytics API | ✅ | `/api/analytics/[kind]` (purchase, dmr, valuation, supplier, gst-freight, project, contractor) + `/purchase-reports`, `/dmr-reports`, `/project-consumption`, `/contractor-consumption`, `/stock-valuation`, `/supplier-reports`, `/gst-freight-reports` via reusable `RegisterReport` (printable, totals, honest mixed-unit notes) |
| DMR historical register recovery | ✅ | Detected 0 rows in active DB at verification time; re-imported the preserved original workbook (HISTORICAL_REGISTER_ONLY) → 1,889 lines / 2,232 exceptions / ₹98,406,083.94 reconciled exactly with the audit |
| Dashboard + analytics integration test | ✅ | `tests/integration/dashboard-analytics.mjs` - **14/14 passed** (company isolation, DMR 1889 lines, all 7 registers 200, 401 anon) |
| tsconfig excludes backup snapshots | ✅ | `backups`, `tmp` excluded so archived copies never break typecheck |
| Approval workflow configuration | ✅ | Migration 0019 `approval_policies`; `/approval-config` UI (per-document-type sequential steps, 1-5 steps); `getApprovalSteps` wired into MREQ/PR/PO/RFQ/COUNT submit routes (ADMIN fallback) |
| OCR module - local Tesseract engine | ✅ | tesseract.js (WASM Tesseract) + bundled `@tesseract.js-data/eng` traineddata (offline), sharp preprocessing, pdfjs-dist text-layer PDFs; no external OCR service |
| OCR module - database & queue | ✅ | Migration 0020: `ocr_documents`, `ocr_jobs` (durable queue, lease, retries), `ocr_settings`, `ocr_usage`, `ocr_corrections`; worker `scripts/ocr-worker.mjs` with restart recovery, timeout, bounded concurrency 1 |
| OCR module - API & UI | ✅ | `/api/ocr/documents` (upload with magic-byte validation, dup 409, quotas), `/[id]` (detail, save corrections, reprocess, human review, cancel), `/api/ocr/stats`, `/api/admin/ocr-settings`; `/ocr` verification screen (side-by-side preview, editable fields/lines, low-confidence highlighting, matching suggestions); `/admin/ocr` Super Admin controls |
| OCR module - security | ✅ | Private storage + DB-validated downloads, cross-company 404, rate limits, no stock posting (verified), untrusted OCR text sanitised |
| OCR end-to-end test | ✅ | `tests/integration/ocr-flow.mjs` - **15/15 passed** (validation negatives, quota/module 403, duplicate 409, worker extraction of MRN/supplier/line items, isolation 404s, owner download, human review, zero stock side effects) |
| Public SaaS website | ✅ | Landing `/` (hero, preview, workflow, features, industries, security, plans), `/features`, `/industries`, `/pricing` (DB plans), `/about`, `/support`, `/contact`, `/demo`, `/register`, `/legal/[slug]`, `/superadmin/login`; ERP dashboard moved to `/dashboard`; sitemap + robots with private areas disallowed |
| SaaS platform data & management | ✅ | Migration 0021 (`site_content`, `site_plans`, `registrations`, `demo_requests`, `contact_messages`, `password_resets`, `email_verifications`); `/admin/website` (content, plans, registrations, enquiries, tickets); approval → real provisioning (`services/companyProvisioning.ts`) with forced first-login password change |
| Registration & auth extras | ✅ | `/api/public/register` (validation, duplicates, honeypot, rate limits, 20-pending quota), password reset token flow, support tickets API, Super Admin portal role check |
| Local DB reset & base demo seed | ✅ | Verified backup → guarded reset → 21 migrations re-applied → `scripts/seed-demo-base.mjs` (Medhavya company, both admin accounts, 10 roles, 9 demo users, masters: 3 warehouses, 5 projects, 5 departments, 15 UOMs, 10 categories, 20 suppliers, 100 products) |
| Post-reset verification | ✅ | Public pages 200; Company Admin 403 before password change then 200; Super Admin 200; platform admin API 200 |
| Transactional demo dataset | ⬜ PENDING | POs/GRNs/MIS/invoices/DMR demo/OCR samples not yet generated - see `docs/PENDING_FEATURES.md` |
| Homepage redesign (Dark, full-width) | ✅ | Navy `#070B18` canvas with blue→violet gradient accents and emerald highlights; edge-to-edge 100% width (fluid `px-5 sm:px-8 lg:px-12 xl:px-16` gutters, no `max-w-7xl`); readable type scale (16px+ body, 18px+ leads, larger labels) with restrained medium weights; hero + dashboard preview, trust band, 7-step workflow, 6 operation cards, industries split + `WarehouseArt` SVG, interactive OCR demo, security band, DB-driven pricing toggle, FAQ, CTA band, footer; "Product of Medhavya" glow badge in hero and footer matching login/register |
| Public inner pages dark design | ✅ | `PublicShell` (dark nav + footer) applied to `/features`, `/industries`, `/pricing` (reuses `HomePricing` with `h1`), `/support`, `/demo`, `/about`, `/contact`, `/legal/[slug]`; dark `PublicFormsDark` variants preserve existing field ids/endpoints/`RegisterForm` untouched; `/login` + `/register` unchanged dark gradient cards; all sections 100% width with the same type scale |
| Public pages Playwright test | ✅ | `tests/web/pages.spec.mjs` - **96/96 passed** (all 15 header/footer routes 200, dark shell `rgb(7, 11, 24)`, dark nav auth links + footer on every marketing route, h1 rendered, no desktop/mobile horizontal overflow, no browser runtime errors) |
| ERP inner pages dark theme | ✅ | Default `'dark'` in `ThemeContext` applied to non-public app routes; `.erp-shell`/`.erp-sidebar` overrides in `globals.css` (canvas `#0b1220`, panels `#111c2e`, sidebar `#080d19`/`#060A15`); dashboard KPI tiles recolored blue/green/amber/red via `Dashboard.tsx`; verified `/dashboard` and `/po` screenshots |
| Animation layer | ✅ | Pure-CSS keyframes (fade-up, float, scan, pulse-ring, arrow, bar-grow) with delays; drifting hero glows, twinkling particles, panning gradient headline, sheen on primary CTAs, pulsing dashboard glow and growing KPI bars; `HomeMotion` IntersectionObserver scroll-reveal (`[data-reveal]` + stagger) on homepage sections; `prefers-reduced-motion` disables all motion and keeps content visible |
| Sidebar accordion menus | ✅ | At most one sidebar group stays expanded at a time; opening another group closes the previous one, clicking the open group collapses it, filtered/searched groups auto-expand for visibility |
| Product brand renamed | ✅ | Website name **Stock Inventory ERP** (DB `site_content` + all public metadata); company record remains Medhavya; login credit stays "Product of Medhavya" |
| Registration page design | ✅ | Same dark gradient card design as login, `max-w-3xl` |
| Playwright homepage test | ✅ | `tests/web/home.spec.mjs` - **21/21 passed** (desktop nav links 200, login/register hrefs, plan cards, billing toggle, FAQ accordion, OCR demo tabs/re-run, tablet hamburger menu, mobile no-overflow + CTA) |
| Post-reset DMR state | ℹ️ | Historical register cleared by the authorized reset; source workbook preserved at `docs/private/DMR FROM 1st APRIL 2026.xlsx`; re-import via `node scripts/dmr-import.mjs --file "docs/private/DMR FROM 1st APRIL 2026.xlsx"` when needed |

Remaining open items: transactional demo dataset and historical DMR re-import (see rows above and `docs/PENDING_FEATURES.md`). During this session the landing page, all public header/footer pages and the logged-in ERP shell were restyled to the dark theme as requested, and the ERP inner pages were recolored to the navy + blue/green/amber/red palette; the legacy light components (`PublicNav`, `PublicFooter`, `PricingSection`, `FaqAccordion`, `DashboardMock`) remain in the repo for compatibility.

OCR limitations (documented in docs/OCR_LOCAL_SETUP.md): scanned-PDF page rendering unavailable locally (text-layer PDFs work), Hindi traineddata not bundled, deskew not implemented, handwriting recognition is unreliable by nature - manual entry remains the reliable path. Full details in docs/OCR_ARCHITECTURE.md, OCR_SECURITY_REPORT.md and OCR_TEST_REPORT.md.

Known architecture decisions recorded this session: single MariaDB instance with company isolation via `companyId` (dedicated per-company databases documented as a future deployment step in DEPLOYMENT_COST_PROTECTION_CHECKLIST.md); in-memory rate limits / metrics are single-process and reset on restart (documented in lib/costProtection.ts).

## Next safe action

MariaDB 10.4.32 is end-of-life: prepare an isolated-instance upgrade to a maintained MariaDB LTS (never in place, only with verified backups - see KNOWN_LIMITATIONS). Then continue building the remaining navigation modules (RFQ → quotation → comparison is the next procurement chain) on top of the existing engines, reusing `services/stockService.ts` for every stock-affecting step.

## 18 December 2026 — control panel audit (Phase A)

Loopback MariaDB 10.4.32 data-erp. Verified encrypted checkpoint c5fe41b8a4e9b2d4 (81 table checksums, storage and source). One Medhavya company, 100 products, 10 memberships, 11 users. No registered Oasis or MFA table. Explicit approval for separate synthetic Oasis. Generic ADMIN portal login, shared cookie selection, companyId-only employee query returning hashes, incorrect module keys and absent company API policy reproduced in source. Prior acceptance assertions superseded.

## DMR module (design pass)
- Added eight DMR Register screens and navigation entries (dashboard, register, import preview, import history, reconciliation, exceptions, MRN/GRN mapping, reports).
- DMR build type errors fixed; production build passes.
- Open: server-side browser import, manual mapping writes, GRN linkage, exception reopen, full security regression. See docs/DMR_IMPLEMENTATION_REPORT.md.

## Final verification pass
- Multi-company isolation: 8 checks (all company-scoped; one response-shape bug fixed).
- Backup restore: all 9 databases restored into scratch databases successfully.
- OCR: 10/10 processed locally (88.5% average confidence).
- DMR API row/tuple bug fixed; dashboard shows 1,889 lines and the real bill total.
- PO approval blocked by self-approval protection and demo users' first-login password change.
- Enterprise plan assignment blocked by unconfigured allowances.
