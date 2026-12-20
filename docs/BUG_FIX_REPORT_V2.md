# Bug Fix Report V2

Date: 2026-12-20
Project: `stock-inventory-erp-v1` (Next.js 16.2.6 + Supabase PostgreSQL, schema-per-company)
Deployment status: **not deployed** (local fixes + local verification only; deployment requires authorization)

## Summary

| Bug | Severity | Status | Evidence |
|---|---|---|---|
| BUG-001 Invoice attachment 404 | High | **Not reproducible on HEAD; hardened** | File API integration: 20 passed / 0 failed; missing-object error now explicit 404 |
| BUG-002 DMR mapping reports GRN table unavailable | High | **Not reproducible on HEAD; GRN linkage corrected** | DMR reconciliation API: 8 passed / 0 failed; synthetic import mapping: 6 passed / 0 failed |
| BUG-003 MRN print shows warehouse ID | Medium | **Fixed in code** | `tsc` clean, production build passes; browser print verification pending |
| BUG-004 Quotation draft total unlabeled GST | Medium | **Fixed in code** | Draft now shows Subtotal / GST / Grand total with the same rounding as the API; browser verification pending |

Automated regression suite: `tests/web/api-read-audit.mjs` -> **116 passed, 0 failed**.
TypeScript: `npx tsc --noEmit` -> clean. Production build: `npm run build` -> passed.

---

## BUG-001 - Invoice attachment returns HTTP 404

- Severity: High
- Original reproduction: Acme admin -> GRN-00001 -> attachment `invoice-SC-2026-0412.png` -> View -> 404 `{"error":"Not found"}`.

### Root cause
- The attachment metadata exists: `receipt_attachments.storedPath = co_43cce44fb8905458b7317086/mrn/2026/12/f6871abc4928f153-invoice-SC-2026-0412.png`, `companyId = co_43cce44fb8905458b7317086`.
- The storage object exists in the private `erp-documents` bucket (70 bytes, `image/png`) and downloads successfully with the server-side Supabase client.
- `/api/files/[...path]` authorizes `mrn/*` keys against `receipt_attachments` scoped by company, then streams from Supabase Storage. On current HEAD the request succeeds (200), so the live 404 came from an earlier build / masked storage failure path that commit `7d25250` already stopped masking.
- Remaining real defect found: if metadata exists but the storage object is missing, `downloadObject` threw a generic error and the API returned **500**, not an appropriate error.

### Files modified
- `lib/storage.ts` - `downloadObject` now distinguishes a genuinely missing object (404 `File not found in storage`) from a storage outage (500 `Storage download failed`).

### Fix implemented
- Explicit 404 for missing storage objects, 500 for real storage failures; no masking, no fallback data.
- Existing authorization retained: company-scoped key ownership, metadata lookup, private bucket, signed URL only after access validation.

### Automated test evidence (local, real tenant session)
- Existing invoice opens: 200 `image/png`, 70 bytes.
- Signed URL (`?signed=1`) issued and downloads the object.
- Unauthenticated: 401. Cross-company (QA tenant requesting Acme file): 404.
- Unknown attachment, disallowed extension (`.exe`), path traversal: 404.
- Uploads: PNG, JPG, WEBP, PDF -> 201, then download 200; invalid type 400; magic-byte mismatch 400; cross-company upload 404; missing CSRF 403; duplicate content 409.
- Metadata-with-missing-object -> 404 `File not found in storage` (previously 500).
- Totals: file API **20 passed / 0 failed**; missing-object test **1 passed / 0 failed**.

### Browser testing evidence
- Not executed (no Playwright/browser harness installed in this project). The file URL was exercised over HTTP with a real minted tenant session.

### Remaining risks
- UI click-path not browser-verified.
- Orphan storage objects if a DB insert fails after upload (minor).

---

## BUG-002 - DMR MRN/GRN mapping reports unavailable GRN table

- Severity: High
- URL: `/dmr/mapping`, error `GRN document table not available`.

### Root cause
- The string no longer exists in the codebase; `grn_receipts`, `grn_items`, `mrn_receipts` all exist in the tenant schema and the reconciliation API returns 200.
- Real defect found in `mrn` reconciliation: the GRN join went through `mrn_receipts.docNo`. When a live MRN row does not exist (Acme has GRN-00001 with `mrnNo=MRN-00001` but no `mrn_receipts` row), a legacy DMR MRN was reported `NOT LINKED` even though the GRN reference matches.

### Files modified
- `app/api/dmr/reconciliation/route.ts` - GRN is joined directly on `grn_receipts.mrnNo = dmr_import_rows.legacyMrnNo` and `grn.companyId`, so references resolve regardless of the live MRN row; MRN existence is still reported separately.

### Fix implemented
- Correct legacy MRN -> live MRN and legacy MRN -> GRN relationships.
- All queries remain company-scoped through `dmr_import_batches.companyId`.
- Zero matching rows produce an empty result (proper empty state), never a table-unavailable error.

### Automated test evidence
- All five reconciliation types (`mrn`, `material`, `vendor`, `exceptions`, `summary`): HTTP 200, no table error, empty arrays when no imports. 8 passed / 0 failed.
- Synthetic imported DMR batch (2 rows, one `MRN-00001` matching GRN-00001, one unknown): GRN link resolved to `GRN-00001` with status LINKED; unknown MRN stays `NOT LINKED`; total distinct MRNs = 2; summary shows 2 rows; inventory total unchanged (1180) proving historical imports do not alter live stock. 6 passed / 0 failed.

### Browser testing evidence
- Not executed (no browser harness). API exercised with real tenant sessions.

### Remaining risks
- DMR Excel import UI and report exports not browser-tested in this pass.

---

## BUG-003 - MRN print displays internal warehouse ID

- Severity: Medium

### Root cause
- `app/grn/[id]/mrn/page.tsx` printed `grn.warehouseId` and `grn.poId` raw. The gate pass printed `productId`. The PO invoice used a misleading `Main Warehouse` fallback.

### Files modified
- `app/grn/[id]/mrn/page.tsx` - resolves warehouse via `/api/warehouses` (name; `(archived)` suffix when not ACTIVE; `Unavailable (archived or removed)` when missing) and the PO number via `/api/po/{id}`.
- `app/stock-transfers/[id]/gate-pass/page.tsx` - removed the internal Product ID column.
- `app/po/[id]/invoice/page.tsx` - warehouse shows the real name, or an explicit unavailable label, never a fake fallback.

### Automated test evidence
- `npx tsc --noEmit`: clean. `npm run build`: passed.

### Browser testing evidence
- Print preview / PDF output not captured in this environment.

### Remaining risks
- Visual print layout not independently reviewed.

---

## BUG-004 - Quotation draft total excludes GST without labeling

- Severity: Medium

### Root cause
- `app/quotations/page.tsx` displayed a single `Total` equal to sum of `qty * rate` (pre-tax), while the API saves a GST-inclusive total.

### Files modified
- `app/quotations/page.tsx` - draft summary now shows **Subtotal**, **GST**, **Grand total** using the same per-line rounding as the API (`round2(qty*rate)` then `round2(amount*(1+tax/100))`), so frontend and backend agree.

### Expected example (10 x ₹7, 18%)
- Subtotal ₹70.00, GST ₹12.60, Grand total ₹82.60.

### Automated test evidence
- `npx tsc --noEmit`: clean. `npm run build`: passed. The calculation mirrors the tested API computation (integration test `tests/integration/rfq-adjustment-flow.mjs` expects 295 for 20 x 12.5 @ 18%).

### Browser testing evidence
- Not executed.

### Remaining risks
- Visual check of the modal not performed; per-line "Amount" column remains taxable value by design.
