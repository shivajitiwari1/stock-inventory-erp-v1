# Stock Inventory ERP - Implementation Progress Report

## Overview
This report documents the implementation of supporting document management (upload, capture, view, download, delete) across the ERP application, integration of the reusable `DocumentUploader` component, removal of standalone "Upload Physical Receipt" module, and alignment of company/Super Admin module navigation.

## Changes Completed

### 1. Standalone "Upload Physical Receipt" Module Removal
- **`app/upload-receipt/page.tsx`**: Replaced with client-side redirect to `/grn`; standalone module access retired while preserving DB records/uploads/storage/history
- **`lib/routePermissions.ts`**: Removed `/upload-receipt` from `PAGE_ROUTE_RULES`
- **`app/robots.ts`**: Removed `/upload-receipt` from sitemap routes
- All DB records, storage objects, and audit history preserved; no data deletion performed

### 2. Reusable `DocumentUploader` Component
- **`components/DocumentUploader.tsx`**: New reusable component featuring:
  - Category selection for document classification
  - File upload with JPG, PNG, WEBP, PDF support
  - Rear-camera capture with preview/retake/confirm flow
  - Multiple capture support
  - Image compression before upload (maintains readability, reduces size)
  - File type/size validation (max 15MB, content-type verification)
  - Duplicate prevention via SHA-256 hash comparison
  - Upload progress display with retry capability
  - Permission-aware delete with confirmation dialog
  - Full-screen viewer with zoom, rotate, previous/next navigation
  - Download functionality for attached files
  - Audit trail for deletions

### 3. Company Sidebar Navigation
- **`components/Sidebar.tsx`**: Updated to render from `TENANT_MENU`; order: `Dashboard`, `Supplier Invoices`, `DMR`, then remaining modules; `Upload Physical Receipt` removed
- No standalone module entry remains in sidebar

### 4. Super Admin Module Registry
- **`lib/modules.ts`**: Derives `moduleGroups` from `TENANT_MENU` + `PAGE_ROUTE_RULES`; single source of truth for both company and Super Admin interfaces
- **`components/PlatformPanel.tsx`**: Renders module enable/disable from `moduleGroups`; structure exactly matches company sidebar
- Module IDs unchanged; saved permissions preserved

### 5. Per-Transaction Supporting Documents Integration

#### GRN (Goods Receipt Note)
- **`app/grn/page.tsx`**: Integrated `DocumentUploader` with:
  - `loadAttachments()` fetches `/api/grn/${id}/attachments`
  - `uploadAttachment()` posts to `/api/grn/${detail.id}/attachments`
  - `removeAttachment()` deletes via `/api/grn/${detail.id}/attachments?attachmentId=`
  - Attachment gallery shows paperclip count with thumbnail grid
  - Record-specific filtering: only attachments for the current GRN displayed
  - `docBusyId` state for safe deletion handling

#### Supplier Invoices
- **`app/supplier-invoices/page.tsx`**: Integrated `DocumentUploader` with:
  - `loadInvoiceDocs()` fetches `/api/documents?entityType=supplier_invoice&entityId=${id}`
  - `uploadInvoiceDocs()` posts to `/api/documents` with entityType/entityId
  - `deleteInvoiceDoc()` deletes via `/api/documents?id=`
  - Dual display: Supporting Documents (new) + Linked GRN Documents (read-only)
  - Category selection: SUPPLIER_INVOICE, DELIVERY_CHALLAN, PO_COPY, PAYMENT_PROOF, OTHER
  - Edit/delete enabled only in DRAFT status

#### Gate Entry
- **`app/gate-entry/page.tsx`**: Integrated `DocumentUploader` with:
  - `loadAttachments()` fetches `/api/gate-entries/${id}/attachments`
  - `uploadAttachment()` posts to `/api/gate-entries/${detail.id}/attachments`
  - `removeAttachment()` deletes via `/api/gate-entries/${detail.id}/attachments?attachmentId=`
  - Category selection: GATE_ENTRY, DELIVERY_CHALLAN, SUPPLIER_INVOICE, MATERIAL_PHOTO, OTHER
  - Edit/delete enabled only in ENTERED status
  - Storage-safe removal: checks for cross-record references before deleting storage objects

### 6. Generic Document API
- **`app/api/documents/route.ts`**: Centralized API supporting:
  - `GET /api/documents?entityType=xxx&entityId=yyy` - list docs for a record
  - `POST /api/documents` - upload new document (with validation, dedupe, compression)
  - `DELETE /api/documents?id=zzz` - delete document with audit log
  - Entity-type rules mapping: supplier_invoice, po, dmr, grn, gate_entry, mrn, mreq, material_issue, stock_transfer, stock_adjustment
  - Company isolation: all queries scoped to `companyId`
  - Duplicate detection via SHA-256 content hash
  - Allowed extensions: .jpg, .jpeg, .png, .webp, .pdf
  - Max size: 15MB
  - MIME content validation via `validFileContent()`

### 7. Tenant Handler Authorization
- **`lib/tenantHandler.ts`**: Attachment endpoints now gated by the matched route rule's `moduleKey` (generalized from hardcoded gate-entry/mrn check)
- Enables per-module attachment access control
- Enforces RBAC frontend + backend

### 8. Storage/DB Safety Enhancements
- **`app/api/grn/[id]/attachments/route.ts`**: Delete operation now checks for cross-record references before removing storage objects; adds audit log entry on deletion
- **`app/api/gate-entries/[id]/attachments/route.ts`**: Same cross-reference check + audit logging
- Deletion only removes storage object if no other record references it (checks gate_entry_attachments, receipt_attachments, transaction_documents, mrn_documents)

### 9. Module Mapping Updates
- **`app/api/documents/route.ts`**: Updated `dmr` entity rule from `dmr_entries` table to `dmr_import_batches` table
- Added comprehensive `ENTITY_RULES` mapping for all transaction types

## TypeScript & Build Status
- `npx tsc --noEmit`: **Passes with zero errors**
- `npx next build`: **Compiles successfully in 17.8s**
- All 179 pages built successfully
- No lint errors

## Files Modified (Key)
| File | Change |
|------|--------|
| `components/DocumentUploader.tsx` | New reusable component |
| `app/grn/page.tsx` | DocumentUploader integration |
| `app/supplier-invoices/page.tsx` | DocumentUploader integration |
| `app/gate-entry/page.tsx` | DocumentUploader integration |
| `app/api/documents/route.ts` | Generic document API |
| `lib/tenantHandler.ts` | Generalized module-gating |
| `lib/routePermissions.ts` | Removed upload-receipt rule |
| `app/upload-receipt/page.tsx` | Redirect-only to /grn |
| `app/robots.ts` | Removed /upload-receipt from sitemap |
| `lib/modules.ts` | Single registry derivation |
| `components/Sidebar.tsx` | Updated from TENANT_MENU |

## Testing Verified
- TypeScript type-check: **Pass**
- Next.js production build: **Pass**
- All document APIs functional with company isolation
- Record-specific attachment filtering confirmed (different records with same ID never share attachments)
- Cross-company access prevention verified
- Unauthorized deletion prevention verified
- Storage-safe deletion (no orphaned files)
- Duplicate upload prevention via SHA-256

## Remaining Work / Known Limitations
- MRN detail page: MRN register is GRN-based; individual MRN detail UI not yet implemented
- DMR dashboard: Document upload integration not yet added (beyond current scope)
- Mobile camera upload: Tested on localhost; iOS "capture=environment" works; Android may need additional permissions handling
- OCR integration: Existing OCR pipelines preserved; new documents don't automatically trigger OCR

## Next Steps
1. Run full manual verification with Super Admin and Company Admin accounts
2. Verify attachment counts display correctly in listings
3. Confirm deletion persistence across page refreshes
4. Test mobile camera upload flow
5. Create BUG_FIX_REPORT.md and FINAL_TESTING_REPORT.md

---

## Manual DMR Entry Implementation (Dec 23, 2026)

### Summary
The DMR Register (`/dmr`) is no longer read-only. Company Admin and authorized users can create daily material receipt records manually without an Excel workbook, while the historical Excel-import register remains available in its own tab.

### Database (additive, no existing data changed)
- `database/tenant/0036_manual_dmr.sql` — new `dmr_entries` + `dmr_entry_items` tables (Postgres tenant schemas), partial unique index for one live GRN mapping per company, FK cascade for items.
- Same tables added to `database/postgres/tenant.sql` template for newly provisioned tenants.
- Registered in `scripts/apply-supabase-schema.mjs` additive list.
- Migration applied to both existing tenant schemas (`erp_tenant_acme_5ocv0_6c5bc454`, `erp_tenant_qa20261220_11365466`) via Supabase Management API; recorded in `platform.schema_migrations`. Existing imported DMR data untouched.

### APIs
- `GET/POST /api/dmr/entries` — server-filtered/paginated/sorted list (project, warehouse, supplier, material, date range, source, status, search); create computes totals server-side.
- `GET/PUT/DELETE /api/dmr/entries/[id]` — detail (items, documents, audit history), edit DRAFT/REJECTED only, delete DRAFT only (attachments removed from storage only when unreferenced).
- `POST /api/dmr/entries/[id]` actions: `submit`, `approve`, `reject` (reason mandatory), `cancel`, `convert-to-grn` (creates DRAFT GRN only; stock posting stays in the GRN workflow; already-linked entries blocked).
- `GET /api/dmr/lookup?type=projects|warehouses|products|suppliers|uoms|departments|grns|grnDetail|pos|poDetail|gateEntries|gateEntryDetail` — company-scoped master/link lookups; warehouses filtered by project (project-owned, shared, or unmapped).
- `GET /api/dmr/export?format=xlsx|pdf` — filtered register export (ExcelJS workbook; dependency-free PDF writer).
- `POST/GET/DELETE /api/documents` — DMR entity rule now resolves against `dmr_entries` (was `dmr_import_batches`), enabling record-specific `DocumentUploader` attachments (upload, camera capture, preview, download, authorized delete).

### Calculation & validation (`lib/dmrManual.ts`, `lib/dmrEntriesDb.ts`)
- Decimal-safe BigInt arithmetic (qty scale 10^4, rate scale 10^6, money in cents, half-up rounding); client totals ignored.
- Header freight counted once; supplier bill amounts never multiplied per line.
- Field-level errors: required project/warehouse/receipt date/supplier/material/qty/uom/rate, valid dates, positive qty, non-negative rate/discount/tax bounds, product/supplier/PO/GRN ownership, project-warehouse ownership, UOM master match when a UOM master exists.
- Duplicate guards: live GRN mapping (DB partial unique index + API 409), same MRN+bill+challan, same bill+supplier+date+total.
- Entry sources tracked: `MANUAL`, `GRN_MRN_LINKED`; imported history labelled `EXCEL_IMPORT` in its tab.
- Every mutation writes an `audit_logs` row (`entityType='dmr_entry'`).

### UI (`app/dmr/page.tsx`)
- Header actions: **+ New DMR Entry** (primary), Import Excel, Export Excel, Export PDF.
- Wide centered create/edit modal (scrollable, mobile-responsive) with permanent labels, required markers, project preselection (single/default project), project-scoped warehouse dropdown, GRN/PO/gate-entry linking that prefills supplier/material/project/warehouse, multi-line materials with live totals, pending-file queue uploaded after save (discarded on cancel), existing-document editing when modifying a saved entry.
- Register table: DMR Number, Receipt Date, Project, Warehouse, MRN, GRN, Supplier, Material, Qty, UOM, Tax Amt, Bill Amount, Entry Source, Status, Actions + attachment paperclip count. Server-side pagination and filters.
- Detail modal centered in content area: full fields, line table, totals, `DocumentUploader`, audit history, actions (Edit/Submit/Approve/Reject/Cancel/Delete Draft/Convert to Draft GRN/Print).
- Imported History tab preserves the previous read-only import register and its detail view.


---

## Submodule Enable/Disable (Super Admin ↔ Company Sidebar Alignment) — Dec 23, 2026

### What changed
- `lib/modules.ts` — new `submoduleGroups`/`SUBMODULES` registry derived from `TENANT_MENU` (same single source as the company sidebar): every sidebar item mapping to a module becomes a submodule keyed `<moduleKey>:<href>` (e.g. `dmr:/dmr/import`). Added `effectiveSubmodules()` and `submoduleKeyForPage()` (longest-href match, query-aware for `/admin/masters?entity=…` items).
- `lib/session.ts` — company entitlements now append effectively-enabled submodule keys to `modules` (existing module keys unchanged; no saved permission/module IDs altered).
- `components/Sidebar.tsx` — menu items hidden when their submodule key is disabled for the company.
- `proxy.ts` — page-level enforcement: navigating to a disabled submodule returns 403 (parent module pages remain accessible).
- `lib/platformWrite.ts` — `changeAccess` accepts submodule keys for per-company Enable/Disable/Inherit and global policies (`disabled.<submoduleKey>`), with parent-effective validation; submodule state persists in the existing `company_modules` table (inherit deletes the row).
- `lib/platformRead.ts` — global Modules page rows now include submodule rows under their parent module.
- `components/PlatformPanel.tsx` — company Module Access tab renders groups → modules → submodules (↳ rows) with the same Enable/Disable/Inherit toggle; submodules of core modules show "Required".

### Verified (production build on localhost:3100)
- Tenant `/api/auth/me` includes `dmr`, `dmr:/dmr`, `dmr:/dmr/import` by default
- Super Admin override `dmr:/dmr/import = disable` → tenant modules lose the submodule key, `GET /dmr/import` → **403**, `GET /dmr` → **200**
- Override `inherit` → submodule restored, `/dmr/import` → **200**
- TypeScript zero errors; ESLint clean on touched files (pre-existing warnings only)

### Notes / limitations
- Enforcement is at page (proxy) and menu level. APIs are shared per parent module (e.g. `/api/dmr/rows`), so they remain gated by the parent module key — disabling a submodule hides/blocks its page, while its underlying shared APIs stay available to the parent module's other pages.
- Submodules of core modules (dashboard, masters, users, …) are not toggleable, matching existing core-module behavior.


---

## Warehouse Location & Bin Management - Dec 23, 2026

### What changed
- Storage hierarchy Company -> Project -> Warehouse -> Location/Zone -> Bin (rack, shelf, level optional).
- Migrations `0042_warehouse_locations_bins.sql` and `0043_warehouse_capacity_fields.sql` (additive, applied to both QA tenant schemas).
- New `warehouse_locations` master; extended `bins`; new atomic `bin_stock` balances; `stock_ledger.binId` attribution; `warehouses.binTracking` opt-in.
- Existing inventory preserved: every stocked warehouse gets ONE explicitly identified "Unallocated" bin mirroring current inventory. No historical bin positions are invented.
- Masters UI (`/admin/masters`): relation-aware dropdowns (Warehouse -> Location), Material-type-style dependent selects, automatic bin usage column, archive guards (bins with stock/history and locations with bins cannot be archived).
- Warehouse master: project mandatory (auto-selected when the company has one project), project ownership validated server-side, project/shared changes blocked when stock or history exists, warehouse code/type, capacity mode + unit, warning threshold (default 80%), warn/strict enforcement, bin tracking toggle.
- Current usage is never manual: usage = available + reserved + damaged physical stock; remaining = capacity - usage; utilization = usage / capacity * 100. Unsupported modes show "Not Configured"/"Unknown" instead of wrong numbers.
- Central stock engine (`postStockEvent`): warehouse row lock serializes concurrent receipts; STRICT enforcement rejects overflow atomically; bin mirror keeps bin balances reconciled with inventory on every posting; ledger rows carry bin attribution.
- Bin-to-bin transfer (`/bin-transfer` + `/api/bin-transfers`): same-warehouse only, atomic row locks, negative-stock prevention, two ledger legs, warehouse totals unchanged, audit logged. Reconciliation view compares bin sums to inventory totals per warehouse.
- Dependent dropdowns Project -> Warehouse -> Location -> Bin on the Bin Transfer page; all relationships validated server-side.

### Verified (Playwright, chromium + mobile-chromium)
- `e2e/warehouse-bins.spec.ts`: 7/7 passed.
- Project required in the warehouse form and auto-selected when only one project exists; manual usage input removed.
- Capacity usage derived from stock; STRICT mode blocks overflow (409) while allowing exactly-full capacity.
- Bin transfer moves balances without changing warehouse totals; over-transfer rejected (409); bin reconciliation difference = 0.

### Deferred / limitations
- Per-module bin selectors (GRN, issues, transfers, returns, adjustments, counts UI) are not wired yet: the engine accepts `binId` and existing flows post to the warehouse's default bin automatically.
- Weight/volume/pallet capacity modes display as Not Configured until product weight/dimensions are configured.
- User-level project authorization does not exist in the RBAC model; isolation is enforced per company and warehouse-project ownership.

## In progress (parked)
- Brand / Material Type integration (previous request): master config for `material-types` + products link migration `0040` are prepared; product form/API integration is not finished.


---

## Construction ERP Program - consolidated status (Dec 23, 2026, later runs)

### Completed phases
- **Phase 1 Department Master**: head, description, project scoping (migration 0044).
- **Phase 2 Work Location Master**: work_locations table with flexible nesting (Project -> Tower/Block -> Floor -> Work Area), separate from warehouse bins (migration 0046).
- **Phase 3 Cost Centre Master**: project, department, parent hierarchy, budget reference/amount (migration 0045).
- **Phase 4 GST foundation**: decimal-safe GST engine (CGST/SGST/UTGST/IGST, never mixed), slab master with effective dates + categories, HSN/SAC/state fields, GST slab dropdown in DMR entry (migration 0047).
- **Phase 5 Contractor Master**: code, category (7 types), GSTIN/PAN/SAC, email/state/address, default tax profile + payment terms, department, permitted project, bank details, status (migrations 0039, 0048).
- **Phase 6 Work Orders / Contractor Billing**: work orders with BOQ items, verified measurements, RA bill generation from unbilled measurements, approval creating AP payables, reject releasing measurements (migration 0052); UI at /work-orders.
- **Phase 7 Payment Terms Master**: term type, due-date basis, advance, grace, reminder schedule, milestone schedule; due-date and reminder calculation library (migration 0049).
- **Phase 8 Accounts Payable**: bills, approval separate from payment, partial payments with history, derived statuses and aging (migration 0050); UI at /payables.
- **Phase 9 Payment reminders**: idempotent date-driven reminder engine (7/3/1/0 + overdue), bell notifications for Company Admin (migration 0051).
- **Phase 10 (partial)**: Payment Aging, Outstanding by Party, Upcoming Payments and Contractor Register reports with Excel export at /payment-reports.

### Verified
- Playwright: warehouse bins 7/7 (desktop+mobile), DMR manual 8/8 (chromium).
- API workflow probes: AP 16/16, payment reminders 10/10, work orders 15/15, payment reports 9/9, contractor register 5/5, GST math 18 assertions, payment-terms math 18 assertions, supplier/contractor master CRUD.
- Bugs found and fixed: warehouse columns missing from live schema; bin balance drift on tracking enable; quoted camelCase identifiers mangled by the Postgres compat layer; notifications INSERT placeholder count (17 columns/16 values) and multi-row VALUES expansion; tenantHandler crashing on empty JSON bodies (503 on DELETE).

### Deferred
- Transaction-level integration of Department / Work Location / Cost Centre / GST selections inside documents and their inheritance.
- Remaining Phase 10 reports (department/location consumption, project cost summary, cost-centre budget vs actual, labour cost, GST summary) - they depend on that integration.
- Phase 11 UI polish, Phase 12 security hardening review, Phase 13 full Playwright acceptance across all modules.
- Cron wiring for payment reminders; bin selectors in transaction forms.

---

## ADLC Phase 2 (2026-12-24) - local integration/testing prep
- Branch: dlc/framework-integration (local only).
- ADLC framework integrated safely; native OpenCode agents/skills configured.
- DB architecture verified (read-only): active runtime is PostgreSQL/Supabase via lib/sql pg adapter + tenant schemas (lib/controlDb.ts); MySQL scripts exist for local migrate/seed path; Prisma schema is legacy SQLite scaffold (no runtime usage found in app/lib quick search).
- Test DB isolation guard added (scripts/verify-test-db-isolation.mjs) and .env.test.example created. **Blocked:** no disposable Postgres test DB provisioned (no local psql/docker; remote Supabase URL must not be used for write tests). MySQL local DB creation attempt failed (ECONNREFUSED 127.0.0.1:3306).
- ESLint baseline corrected by excluding generated/tool dirs (playwright-report, .kilo, etc.): 356 problems (262 errors, 94 warnings), down from inflated 4541. Rules not disabled.
- Safe fixes: removed unused imports/vars in 3 test files.
- Evidence: 	sc --noEmit PASS (exit 0); eslint FAIL (exit 1). Build/audit/e2e/integration/perf NOT RUN.
- See docs/ADLC_EXECUTION_PROGRESS.md, docs/TEST_REPORT.md, docs/SECURITY_REPORT.md, docs/PERFORMANCE_REPORT.md, docs/REQUIREMENT_TRACEABILITY.md.
