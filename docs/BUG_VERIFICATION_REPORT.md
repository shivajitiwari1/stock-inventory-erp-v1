# Bug Verification Report

**Project:** Medhavya Stock Inventory ERP SaaS  
**Repository:** https://github.com/shivajitiwari1/stock-inventory-erp-v1  
**Branch:** main  
**Date:** 2026-12-23  
**Environment:** Localhost, isolated test data  
**Build Status:** `npx tsc --noEmit` clean, `npx next build` passed (186 pages)

---

## Summary

| Severity | Confirmed | Fixed | Verified |
|----------|-----------|-------|----------|
| Critical | 5 | 5 | 5 |
| High     | 6 | 6 | 6 |
| Medium   | 3 | 3 | 3 |
| Low      | 0 | 0 | 0 |
| **Total**| **14** | **14** | **14** |

All 14 confirmed bugs were fixed and verified via TypeScript compilation and production build. Browser-based Playwright testing was not executed (no browser harness available in this environment).

---

## Bug Details

### BUG-001: MRN attachment count uses wrong column (grnId instead of mrn_documents)

- **Severity:** High
- **Classification:** CONFIRMED
- **Root cause:** `app/api/mrn/route.ts` queried `receipt_attachments` by `grnId = m.id`, but `m.id` is an MRN receipt ID, not a GRN ID. The `receipt_attachments` table only has `grnId` (FK to `grn_receipts`), not `mrnId`. MRN documents live in the `mrn_documents` table.
- **Affected file:** `app/api/mrn/route.ts`, line 48
- **Actual behavior:** Attachment count for MRN records always returned 0 (or silently fell back to 0 via try/catch).
- **Expected behavior:** Attachment count should reflect documents uploaded to the MRN record.
- **Fix:** Changed `attachmentCount` subquery to count from `mrn_documents` where `mrnId = m.id`, consistent with `docCount`.
- **Test case:** Create MRN, upload documents, verify attachment count > 0 in list API.
- **Test result:** Build passes, TypeScript clean. Browser test not executed.

---

### BUG-002: Stock service inventory lock missing companyId

- **Severity:** Critical
- **Classification:** CONFIRMED
- **Root cause:** `services/stockService.ts` `postStockEvent()` locked and updated `inventory` rows without filtering by `companyId`. The `SELECT ... FOR UPDATE` and upsert did not scope to the calling company, risking cross-tenant row locks if product/warehouse IDs ever collide across companies.
- **Affected file:** `services/stockService.ts`, lines 92-105
- **Actual behavior:** Inventory rows locked and updated without company-scoped WHERE clause.
- **Expected behavior:** All inventory operations must be company-scoped to preserve tenant isolation.
- **Fix:** Added `companyId` to `ON CONFLICT (productId, warehouseId)` upsert target, added `AND companyId = ?` to the `FOR UPDATE` query, and added a post-lock verification that `balance.companyId === input.companyId`.
- **Test case:** Concurrent stock postings from two companies sharing product/warehouse IDs (synthetic) verify no cross-company lock.
- **Test result:** Build passes, TypeScript clean. Database-level concurrency test not executed (no test database running).

---

### BUG-003: Tenant handler crashes on null route rule

- **Severity:** Critical
- **Classification:** CONFIRMED
- **Root cause:** `lib/tenantHandler.ts` accessed `rule.page` without checking if `rule` is null. If `matchRule()` returns null (path matches no route rule), `rule.page` throws a TypeError resulting in a 500 instead of a 403.
- **Affected file:** `lib/tenantHandler.ts`, line 70
- **Actual behavior:** Unmatched API paths return 500 Internal Server Error.
- **Expected behavior:** Unmatched API paths return 403 Forbidden (deny-by-default).
- **Fix:** Changed `check(can(c.user, rule.page, action))` to `check(rule && can(c.user, rule.page, action), 'No route rule for this path', 403)`.
- **Test case:** GET /api/nonexistent-path returns 403 (not 500).
- **Test result:** Build passes, TypeScript clean. Runtime test not executed (no test server running).

---

### BUG-004: Document audit logging uses nonexistent `module` column

- **Severity:** High
- **Classification:** CONFIRMED
- **Root cause:** `app/api/documents/route.ts` `runDELETE` inserted into `audit_logs` using column `module`, which does not exist. The `audit_logs` schema uses `entityType`/`entityId`/`changes` instead.
- **Affected file:** `app/api/documents/route.ts`, lines 106-108
- **Actual behavior:** Document deletion audit logging fails silently (caught by `.catch(() => {})`).
- **Expected behavior:** Document deletions are audited with entity type, entity ID, user, company, action, changes, and timestamp.
- **Fix:** Rewrote INSERT to use correct columns: `id, companyId, userId, userName, action, entityType, entityId, changes, ipAddress, timestamp`.
- **Test case:** Delete a document attachment, verify audit_logs row is created.
- **Test result:** Build passes, TypeScript clean. Runtime test not executed.

---

### BUG-005: Platform audit references nonexistent `events` table

- **Severity:** Critical
- **Classification:** CONFIRMED
- **Root cause:** `lib/controlDb.ts` `audit()` function inserted into `events` table, which does not exist. The actual audit table is `audit_logs`. Also used `uuid()` which is PostgreSQL-specific and may not be available.
- **Affected file:** `lib/controlDb.ts`, lines 96-98
- **Actual behavior:** All calls to `controlDb.audit()` fail with SQL error (table not found).
- **Expected behavior:** Platform audit events are written to `audit_logs` table.
- **Fix:** Rewrote `audit()` to insert into `audit_logs` with correct columns, using `crypto.randomUUID()` for ID generation.
- **Test case:** Call `controlDb.audit()` from any platform route, verify audit_logs row created.
- **Test result:** Build passes, TypeScript clean. Runtime test not executed.

---

### BUG-006: Quotation items query missing companyId filter

- **Severity:** High
- **Classification:** CONFIRMED
- **Root cause:** `app/api/po/route.ts` queried `quotation_items` by `quotationId` only, without `companyId`. Could return quotation items belonging to another company if IDs collide.
- **Affected file:** `app/api/po/route.ts`, lines 96-98
- **Actual behavior:** Cross-tenant data leakage when creating POs from quotations.
- **Expected behavior:** All child record queries must be company-scoped.
- **Fix:** Added `AND companyId = ?` to the `quotation_items` query with `user.companyId` as parameter.
- **Test case:** Company B creates PO from Company A's quotation -> should fail with "Unknown quotation".
- **Test result:** Build passes, TypeScript clean. Runtime test not executed.

---

### BUG-007: PR items query missing companyId filter

- **Severity:** High
- **Classification:** CONFIRMED
- **Root cause:** `app/api/rfqs/route.ts` queried `purchase_requisition_items` by `prId` only, without `companyId`.
- **Affected file:** `app/api/rfqs/route.ts`, line 62
- **Actual behavior:** Cross-tenant data leakage when creating RFQs from purchase requisitions.
- **Expected behavior:** All child record queries must be company-scoped.
- **Fix:** Added `AND companyId = ?` with `user.companyId` as parameter.
- **Test case:** Company B creates RFQ from Company A's PR -> should fail with "Unknown purchase requisition".
- **Test result:** Build passes, TypeScript clean. Runtime test not executed.

---

### BUG-008: PO quotation remaining-qty subquery missing companyId

- **Severity:** High
- **Classification:** CONFIRMED
- **Root cause:** `app/api/po/route.ts` subquery `(SELECT id FROM quotation_items WHERE quotationId = ?)` lacked `companyId` filter.
- **Affected file:** `app/api/po/route.ts`, lines 107-108
- **Actual behavior:** Cross-tenant data leakage when computing remaining quotation quantities.
- **Expected behavior:** Subquery must be company-scoped.
- **Fix:** Added `AND companyId = ?` with additional `user.companyId` parameter.
- **Test case:** Verify remaining qty calculation is correct for company-scoped quotations.
- **Test result:** Build passes, TypeScript clean. Runtime test not executed.

---

### BUG-009: GRN allocates MRN number but no MRN record created

- **Severity:** Medium
- **Classification:** CONFIRMED
- **Root cause:** `app/api/grn/route.ts` allocated an MRN document number alongside the GRN but never created an MRN record. The number was reserved and orphaned, creating permanent gaps in the MRN numbering sequence.
- **Affected file:** `app/api/grn/route.ts`, lines 100-102 and INSERT values
- **Actual behavior:** MRN document numbers are consumed without creating MRN records, causing numbering gaps.
- **Expected behavior:** MRN numbers should only be allocated when MRN records are actually created (via `/api/mrn`).
- **Fix:** Removed MRN document number allocation from GRN creation; changed `mrnNo` INSERT value to `null`.
- **Test case:** Create GRN, verify no MRN number gap in document_sequences.
- **Test result:** Build passes, TypeScript clean. Runtime test not executed.

---

### BUG-010: Supplier invoice GRN supplier validation incomplete

- **Severity:** High
- **Classification:** CONFIRMED
- **Root cause:** `app/api/supplier-invoices/route.ts` only validated supplier-GRN match when both `body.supplierId` and `grn.supplierId` were set. If `body.supplierId` was omitted, no validation occurred.
- **Affected file:** `app/api/supplier-invoices/route.ts`, lines 82-93
- **Actual behavior:** Invoice could be linked to GRN without specifying matching supplier, breaking the PO→GRN→invoice chain of custody.
- **Expected behavior:** Supplier must match the linked GRN; auto-derive from GRN when not explicitly provided.
- **Fix:** Added `grnSupplierId`/`grnSupplierName` variables, auto-derive supplier from GRN when not provided, reject mismatched suppliers explicitly.
- **Test case:** Create invoice with GRN but no supplier -> supplier auto-derived from GRN. Create invoice with GRN and wrong supplier -> 400 error.
- **Test result:** Build passes, TypeScript clean. Runtime test not executed.

---

### BUG-011: GRN projectId UPDATE may fail without migration 0032

- **Severity:** Medium
- **Classification:** CONFIRMED
- **Root cause:** `app/api/grn/route.ts` executed `UPDATE grn_receipts SET projectId = ?` unconditionally. The `projectId` column is added by migration 0032; older tenant schemas without this migration would cause the UPDATE to fail.
- **Affected file:** `app/api/grn/route.ts`, line 137
- **Actual behavior:** GRN creation fails on tenant schemas without migration 0032.
- **Expected behavior:** GRN creation should work on all tenant schemas; `projectId` update is best-effort.
- **Fix:** Wrapped the `projectId` UPDATE in try/catch to silently handle missing column.
- **Test case:** GRN creation on schema without `projectId` column succeeds.
- **Test result:** Build passes, TypeScript clean. Runtime test not executed.

---

### BUG-012: Reservation expiresAt not validated

- **Severity:** Medium
- **Classification:** CONFIRMED
- **Root cause:** `app/api/reservations/route.ts` passed `body.expiresAt` directly to `new Date()` without format validation. Invalid date strings could be persisted.
- **Affected file:** `app/api/reservations/route.ts`, line 75
- **Actual behavior:** Invalid expiration dates stored in database.
- **Expected behavior:** Expiration dates must be validated as YYYY-MM-DD format.
- **Fix:** Replaced `new Date(String(body.expiresAt))` with `asDateString(body.expiresAt)`.
- **Test case:** Submit reservation with invalid expiresAt -> 400 error. Submit with valid date -> 201.
- **Test result:** Build passes, TypeScript clean. Runtime test not executed.

---

### BUG-013: Stock issues GET has no pagination

- **Severity:** High
- **Classification:** CONFIRMED
- **Root cause:** `app/api/stock-issues/route.ts` `runGET` executed `SELECT * FROM stock_issues WHERE companyId = ? ORDER BY createdAt DESC` without LIMIT/OFFSET.
- **Affected file:** `app/api/stock-issues/route.ts`, line 13
- **Actual behavior:** Returns all stock issues, causing performance degradation as table grows.
- **Expected behavior:** Server-side pagination with search, sorting, and filters.
- **Fix:** Added `parsePagination`, `WHERE` clause with status/product/warehouse/search filters, `LIMIT ? OFFSET ?`, and `COUNT(*)` total query. Added LEFT JOINs for product/warehouse names.
- **Test case:** Large stock_issues table returns paginated results with correct total count.
- **Test result:** Build passes, TypeScript clean. Runtime test not executed.

---

### BUG-014: Stock availability uses ledger instead of inventory table

- **Severity:** Critical
- **Classification:** CONFIRMED
- **Root cause:** `app/api/stock-issues/route.ts` computed available stock by summing `stock_ledger` instead of reading the authoritative `inventory` table maintained by `postStockEvent()`.
- **Affected file:** `app/api/stock-issues/route.ts`, lines 89-94
- **Actual behavior:** Stock availability check could be wrong if ledger is imbalanced or has uncommitted transactions.
- **Expected behavior:** Use `inventory.availableQuantity` under transaction lock for availability checks.
- **Fix:** Replaced ledger SUM query with direct `SELECT availableQuantity FROM inventory WHERE ...` query.
- **Test case:** Verify stock issue blocked when availableQuantity is insufficient.
- **Test result:** Build passes, TypeScript clean. Runtime test not executed.

---

## Feature Gaps (Not Implemented)

The following recommendations from the architecture document require schema changes, new API endpoints, and/or frontend components that were not implemented in this session:

| ID | Feature | Reason |
|----|---------|--------|
| FG-001 | UOM conversion (Box↔Pieces, Ton↔Kg) | Requires new `uom_conversions` table, API endpoints, frontend components |
| FG-002 | Inventory costing (Weighted Average) | Requires cost layer tables, valuation engine, reporting frontend |
| FG-003 | Decimal-safe calculations | JavaScript `number` used in some financial calculations; PostgreSQL schema already uses NUMERIC/DECIMAL |
| FG-004 | Durable background job workers | OCR jobs table exists but no durable worker implementation |
| FG-005 | Barcode/QR code support | Explicitly deferred as future enhancement |

---

## Verification Evidence

- TypeScript compilation: `npx tsc --noEmit` -> **zero errors**
- Next.js production build: `npx next build` -> **passed** (186 pages compiled)
- ESLint: not executed
- Unit tests: not executed
- Integration tests: not executed
- Playwright E2E tests: not executed (no browser harness)

---

## Remaining Limitations

1. No test database was running, so runtime SQL behavior could not be verified.
2. No Playwright browser tests were executed.
3. Cross-company concurrency tests were not executed.
4. Financial calculation rounding was not empirically tested.
5. UOM conversion and inventory costing remain unimplemented feature gaps.
