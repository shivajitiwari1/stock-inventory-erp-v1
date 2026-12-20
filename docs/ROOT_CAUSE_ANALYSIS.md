# Root Cause Analysis

Date: 2026-12-20
Project: `stock-inventory-erp-v1`

This document records the verified root cause for each bug, what was ruled out, and why the chosen fix addresses the cause rather than the symptom.

## BUG-001 - Invoice attachment 404

### Evidence gathered
1. `receipt_attachments` in `erp_tenant_acme_5ocv0_6c5bc454` contains exactly one row for `invoice-SC-2026-0412.png`:
   - `companyId = co_43cce44fb8905458b7317086`
   - `storedPath = co_43cce44fb8905458b7317086/mrn/2026/12/f6871abc4928f153-invoice-SC-2026-0412.png`
   - `grnId = grn_1797729959884_0cc489e7`, `mimeType = image/png`, `sizeBytes = 70`
2. Supabase Storage (private bucket `erp-documents`): object exists at the same key, size 70, downloads successfully with the server secret.
3. `/api/files/[...path]` authorization path: key ownership (`ownsKey`) -> extension allow-list -> `receipt_attachments` lookup by `storedPath` and `companyId` -> storage download.
4. Replaying the exact request with a real tenant session returns **200 image/png, 70 bytes**.

### Conclusion
The file, metadata, bucket and authorization logic are correct on current HEAD. The reported 404 was produced by an earlier deployed build and/or by the previous error-masking `catch { 404 }` (removed in commit `7d25250`). No hardcoded fallback or public bucket was introduced.

### Real residual defect (fixed)
When metadata exists but the storage object is missing, the route returned 500 "Internal server error". `downloadObject` now throws a typed error: 404 `File not found in storage` for a missing object, 500 `Storage download failed` for an outage. This keeps real infrastructure failures visible and gives missing files the correct status.

## BUG-002 - DMR mapping "GRN document table not available"

### Evidence gathered
1. `grn_receipts`, `grn_items`, `mrn_receipts` all exist in the tenant schema; the error string is no longer present in the source.
2. `/api/dmr/reconciliation` for all five types returns 200 with empty result sets (no imports yet).
3. Acme has `GRN-00001` (`mrnNo = MRN-00001`) but **no** `mrn_receipts` row.
4. The old `mrn` reconciliation joined GRN through `mrn_receipts.docNo`, so the GRN was reported `NOT LINKED` whenever the live MRN row was absent.

### Conclusion
The table-unavailable error is obsolete. The genuine relationship bug was an indirect join. The fix joins `grn_receipts` directly on `mrnNo = legacyMrnNo` scoped by company, while MRN existence remains a separate status. Verified with a synthetic imported batch: matching MRN resolves `GRN-00001` (LINKED), unknown MRN stays `NOT LINKED`, stock unchanged.

## BUG-003 - MRN print shows warehouse ID

### Evidence gathered
- `app/grn/[id]/mrn/page.tsx` rendered `grn.warehouseId` and `grn.poId` directly.
- `app/stock-transfers/[id]/gate-pass/page.tsx` rendered `productId`.
- `app/po/[id]/invoice/page.tsx` fell back to the literal `Main Warehouse` when the ID did not resolve.

### Conclusion
The print templates were bound to internal identifiers instead of resolved master-data. The fix resolves names from the tenant master APIs at render time, marks archived records, and shows an explicit unavailable label when a record is missing - no fabricated fallback.

## BUG-004 - Quotation draft total

### Evidence gathered
- `app/quotations/page.tsx`: draft total = `sum(qty * rate)`.
- `app/api/quotations/route.ts`: saved `totalAmount` = sum of `round2(qty*rate*(1+tax/100))`.

### Conclusion
Two different formulas produced two different numbers (₹70 draft vs ₹82.60 saved). The draft now uses the API formula and displays Subtotal, GST and Grand total separately, so the UI explains the difference instead of hiding it.
