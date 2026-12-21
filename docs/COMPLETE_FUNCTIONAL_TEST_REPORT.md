# Complete Functional Test Report

Date: 2026-12-21
Project: stock-inventory-erp-v1
Status: PARTIAL - executed suites pass; full browser matrix pending

## Test matrix (executed cases)

| Module | Feature | Test case | Expected | Actual | Status | Severity | Bug ID | Fix status | Evidence | Regression |
|---|---|---|---|---|---|---|---|---|---|---|
| Platform | Dashboard API | GET /api/platform/dashboard | 200 JSON | 200 JSON | PASS | - | - | - | Probe output | PASS |
| Platform | Billing API | GET /api/platform/billing | 200 JSON | 200 JSON | PASS | - | BUG-006 (old) | Fixed | Probe output | PASS |
| Platform | Company dashboard | GET /api/platform/companies/{id}/dashboard | 200 JSON | 200 JSON | PASS | - | BUG-002 (old) | Fixed | Probe output | PASS |
| Platform | Module override | POST modules with confirm | 200 or business 409 | 400 without confirm, 200 with | PASS | - | BUG-005 (old) | Fixed | API run | PASS |
| Documents | Existing invoice | GET /api/files/<key> | 200 image/png 70B | 200 image/png 70B | PASS | - | BUG-001 | Verified | curl 200 | PASS |
| Documents | Cross-company | QA session -> Acme file | 404 | 404 | PASS | P0 if failed | - | - | HTTP status | PASS |
| Documents | Uploads | PNG/JPG/WEBP/PDF | 201 + download 200 | 201 + 200 | PASS | - | BUG-001 | Verified | Test output | PASS |
| Documents | Missing object | Metadata without storage object | 404 clear error | 404 File not found in storage | PASS | - | BUG-001 | Fixed | Test output | PASS |
| DMR | Mapping API | All 5 reconciliation types | 200 no table error | 200 | PASS | - | BUG-002 | Verified | JSON keys | PASS |
| DMR | GRN linkage | Legacy MRN matching GRN mrnNo | LINKED GRN-00001 | LINKED GRN-00001 | PASS | - | BUG-002 | Fixed | Synthetic batch | PASS |
| DMR | Unmatched | Unknown legacy MRN | NOT LINKED | NOT LINKED | PASS | - | BUG-002 | Verified | Synthetic batch | PASS |
| DMR | Stock safety | Import does not post stock | Inventory unchanged 1180 | 1180 | PASS | - | - | - | SQL check | PASS |
| OCR | Image | Upload -> auto process | REVIEW_REQUIRED | REVIEW_REQUIRED 93% conf | PASS | - | - | Fixed | E2E output | PASS |
| OCR | PDF text layer | Upload -> process | REVIEW_REQUIRED | REVIEW_REQUIRED | PASS | - | - | Fixed | E2E output | PASS |
| OCR | Scanned PDF | No text layer | FAILED clear message | FAILED clear message | PASS | - | - | Fixed | E2E output | PASS |
| OCR | Retry | Manual reprocess | Requeue + re-fail | Same | PASS | - | - | Fixed | E2E output | PASS |
| OCR | Cron | GET /api/ocr/process with secret | Processes pending | Processed | PASS | - | - | Fixed | Cron output | PASS |
| Inventory | Opening stock | New material opening 5 | available 5 total 5 | 5/5 | PASS | - | - | - | Scenario output | PASS |
| Inventory | Issue | Issue 2 | available 3 | 3 | PASS | - | - | - | Scenario output | PASS |
| Inventory | Gate pass | Save gate pass number | Persisted + shown | GP-QA-TEST-1 | PASS | P2 | BUG-005 | Fixed | Scenario output | PASS |
| Inventory | Usable return | Return 1 usable | Partially Returned, available 4 | Partially Returned, 4 | PASS | P1 | BUG-006 | Fixed | Scenario output | PASS |
| Inventory | Damaged return | Return final 1 damaged | Fully Returned, damaged 1, total 5 | Fully Returned, 1, 5 | PASS | P1 | BUG-006 | Fixed | Scenario output | PASS |
| Inventory | Ledger match | Inventory vs stock_ledger | Equal | Equal | PASS | - | - | - | SQL check | PASS |
| Inventory | Over-return | Return > eligible | 409 | 409 | PASS | - | - | - | Scenario output | PASS |
| Inventory | Over-issue | Issue > available | 409 | 409 | PASS | - | - | - | Scenario output | PASS |
| Inventory | Missing contractor | Issue without contractor | 400 | 400 | PASS | - | - | Fixed | Scenario output | PASS |
| MREQ | Cancelled history | Cancelled MREQ steps | cancelled, not pending | Code fixed, browser pending | PARTIAL | P2 | BUG-008 | Fixed (code) | Diff | Pending |
| Print | MRN print | Warehouse/PO names | Names, no IDs | Code fixed, browser pending | PARTIAL | P2 | BUG-003 | Fixed (code) | Diff | Pending |
| Quotation | Draft totals | Subtotal/GST/Grand | 70 / 12.60 / 82.60 | Code fixed, browser pending | PARTIAL | P2 | BUG-004 | Fixed (code) | Diff | Pending |

## Not executed

Super Admin browser flows, company registration browser flow, master-data CRUD browser matrix, full procurement E2E, DMR workbook import, reports/exports, responsive and accessibility checks.


---

## Update 2026-12-21 - Playwright browser suite executed

Playwright 1.66.1 was installed with Chromium and real browser tests were executed against the local production build (`npm start` via Playwright webServer).

- chromium (Desktop Chrome): **7 passed**
- mobile-chromium (Pixel 5): **7 passed**

Covered: company admin login -> dashboard; 15 module pages with zero HTTP >= 500 responses and zero uncaught page errors; super-admin login page; mobile login layout; password visibility toggle (input type password -> text -> password); two password toggles on the reset page; MRN print resolving the warehouse name and PO number while never printing internal ids (BUG-003 verified in a real browser).

Artifacts: `playwright-report/` (HTML report), `test-results/` (trace, video and screenshot on failure) - both gitignored. Run with `npm run test:e2e` (or `npm run test:e2e:chromium`).

Still not covered: full procurement/inventory/OCR/DMR workflows through the browser, Super Admin MFA login, accessibility (axe) and the 320-1920px breakpoint matrix.


---

## Update 2026-12-21 (second browser pass)

- **axe-core accessibility**: /dashboard, /inventory, /quotations and /ocr now report **0 violations** after fixing: missing `<h1>` on dashboard and inventory loading state, and unlabeled `<select>` elements (aria-labels added). Before: 3 moderate (landmark/heading) and 1 critical `select-name` on two pages.
- **Responsive overflow**: checked 7 widths (320, 375, 390, 430, 768, 1024, 1440) x 5 pages - **no horizontal page overflow**.
- **Load timing (local production build)**: /dashboard navigation 6978ms LCP 6408ms; /inventory navigation 7297ms LCP 6728ms. Slow locally; needs investigation (client-side data fetching). No improvement claimed yet.
- **BUG-004 browser-verified**: quotation draft shows Subtotal ₹70.00, GST ₹12.60, Grand total ₹82.60.
- **BUG-007 browser-verified**: return form shows "remaining 1" and pre-fills qty 1 after a partial return.
- **BUG-008 browser-verified**: cancelled MREQ approval history shows "cancelled", not "pending".
- Auth for tests is seeded through a minted tenant session (storageState) to avoid login rate limits; the real credential login was verified in the earlier run.
