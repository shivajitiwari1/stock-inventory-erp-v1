# Bug Fix Report

| Defect | Root cause | Fix |
|---|---|---|
| MRN post failed 500 | stock_movements insert omitted companyId; the column default pointed at a deleted company and violated the FK | services/stockService.ts writes input.companyId |
| Tenant provisioning missed MRN tables | scripts/control.mjs applied only 0023 | applies database/tenant/0024_mrn.sql |
| Tenant grants missing on new MRN tables | grants are per-table at provisioning | grants reapplied to the Oasis tenant |
| /dmr/mapping 500 | reconciliation query joined a non-existent grn_receipts table | GRN reported honestly as NOT LINKED |
| DMR dashboard showed zeros / malformed batches | DMR API routes mixed raw mysql2 tuples with row-array helpers | fetchRows helper normalizes all queries in dmr, dmr/reconciliation and dmr/reports |
| MRN delete 500 | d1Query used for a DELETE and read affectedRows | d1Run with a typed cast |
| Build failed on 3 API routes | invalid generic constraints / missing imports | fixed types and imports |


---

## 2026-12-21 - regression status of reported bugs

| Bug | Description | Root cause | Fix | Evidence | Status |
|---|---|---|---|---|---|
| BUG-001 | Invoice attachment 404 | storage errors masked as 404; missing-object returned 500 | typed 404/500 in `lib/storage.ts` | File API 20/20, existing invoice 200 | Verified |
| BUG-002 | DMR GRN/MRN mapping | GRN joined only through live MRN row | direct `grn_receipts.mrnNo` join | DMR 8/8 + 6/6 | Verified |
| BUG-003 | MRN print warehouse ID | printed raw IDs | resolve warehouse/PO names | tsc/build; browser pending | Fixed (code) |
| BUG-004 | Quotation GST display | draft used pre-tax sum | Subtotal/GST/Grand total mirrors API | tsc/build; browser pending | Fixed (code) |
| BUG-005 | MIS gate pass not shown | POST ignored `gatePass` | accept `gatePass` into `purpose` | Scenario: purpose = GP-QA-TEST-1 | Verified |
| BUG-006 | Issue stays Issued after returns | return route never updated status | set Partially/Fully Returned + returnedQty | Scenario 21/21 | Verified |
| BUG-007 | Return form shows issued qty | stale cached issue list | refresh issues on open + show remaining | Scenario qty checks; browser pending | Fixed (code) |
| BUG-008 | Cancelled MREQ shows pending | UI ignored request status | render cancelled/skipped states | tsc/build; browser pending | Fixed (code) |

---

## Update 2026-12-21 (second browser pass)

- **axe-core accessibility**: /dashboard, /inventory, /quotations and /ocr now report **0 violations** after fixing: missing `<h1>` on dashboard and inventory loading state, and unlabeled `<select>` elements (aria-labels added). Before: 3 moderate (landmark/heading) and 1 critical `select-name` on two pages.
- **Responsive overflow**: checked 7 widths (320, 375, 390, 430, 768, 1024, 1440) x 5 pages - **no horizontal page overflow**.
- **Load timing (local production build)**: /dashboard navigation 6978ms LCP 6408ms; /inventory navigation 7297ms LCP 6728ms. Slow locally; needs investigation (client-side data fetching). No improvement claimed yet.
- **BUG-004 browser-verified**: quotation draft shows Subtotal ₹70.00, GST ₹12.60, Grand total ₹82.60.
- **BUG-007 browser-verified**: return form shows "remaining 1" and pre-fills qty 1 after a partial return.
- **BUG-008 browser-verified**: cancelled MREQ approval history shows "cancelled", not "pending".
- Auth for tests is seeded through a minted tenant session (storageState) to avoid login rate limits; the real credential login was verified in the earlier run.
