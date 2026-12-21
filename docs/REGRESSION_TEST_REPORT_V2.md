# Regression Test Report V2

Date: 2026-12-20
Environment: local production build (`next build` + `next start` on 127.0.0.1:3000), Supabase project `istsylxeyaslswkfbbwp`.

## Executed commands and actual results

| Check | Command | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | **PASS** - no output, exit 0 |
| Production build | `npm run build` | **PASS** - Next.js 16.2.6 build completed |
| API read audit | `node tests/web/api-read-audit.mjs` | **116 passed, 0 failed** |
| ESLint (repo) | `npm run lint` | **FAIL (pre-existing)** - 869 problems (674 errors, 195 warnings) across the repo; not introduced by this change |
| ESLint (changed files) | `npx eslint <changed files>` | 1 pre-existing `react-hooks/set-state-in-effect` in `app/quotations/page.tsx` line 56 (untouched effect); no errors in new code |
| Unit tests | - | No unit-test runner is configured in `package.json` |
| Playwright E2E | - | **NOT EXECUTED** - Playwright is not installed in this project and no browser harness is available |

## Bug-specific integration tests (real tenant sessions)

### File API / attachments (BUG-001)
`20 passed, 0 failed`:
- existing invoice opens (200 image/png, 70 bytes)
- signed URL issued and downloads
- unauthenticated 401; cross-company 404
- unknown attachment 404; disallowed extension 404; path traversal 404
- uploads PNG/JPG/WEBP/PDF 201 + download 200
- invalid type 400; magic-byte mismatch 400; cross-company upload 404; missing CSRF 403
- duplicate attachment 409
- metadata with missing storage object -> 404 `File not found in storage` (separate test: 1 passed)

### DMR reconciliation (BUG-002)
`8 passed, 0 failed`:
- types mrn/material/vendor/exceptions/summary all HTTP 200 with no table-unavailable error
- QA tenant also 200; unauthenticated 401; QA tenant sees zero Acme rows

`6 passed, 0 failed` with a synthetic imported batch:
- matching legacy MRN resolves GRN-00001 (LINKED)
- unknown MRN remains NOT LINKED
- distinct MRN total = 2; summary total rows = 2
- inventory total unchanged (1180) - historical DMR import does not alter live stock

## Previously verified functionality (section 4 of the brief)

| Area | Status in this pass |
|---|---|
| Demo request submission | Covered by API read audit public endpoints; not re-tested end-to-end in browser |
| Super Admin dashboard 503 | Not re-executed this pass (fixed and verified in earlier pass) |
| Payments and Billing 503 | Not re-executed this pass |
| Stock Valuation 500 | Not re-executed this pass |
| Quotation Comparison blank RFQ dropdown | Empty state added earlier; not re-verified in browser |
| Quotation rates and totals | API formula mirrored in draft UI; integration expectation 295 for 20x12.5@18% |
| Company Settings profile fields | Not re-executed |
| Company-specific Super Admin dashboard | Not re-executed |
| Company module Disable/Enable/Inherit | Not re-executed this pass (verified in earlier pass) |
| RFQ creation/submission | Not re-executed this pass |
| Supplier quotation creation/submission | Not re-executed this pass |
| Maker-checker self-approval prevention | Covered by `tests/integration/rfq-adjustment-flow.mjs` when run (requires a running app); not run this pass |
| Supabase persistence | Exercised by all DB-backed tests above |

## Honest gaps

- No browser-level (Playwright) evidence for any workflow.
- No concurrency stress test run in this pass.
- The pre-existing ESLint backlog is not resolved.


---

## Update 2026-12-21 (second browser pass)

- **axe-core accessibility**: /dashboard, /inventory, /quotations and /ocr now report **0 violations** after fixing: missing `<h1>` on dashboard and inventory loading state, and unlabeled `<select>` elements (aria-labels added). Before: 3 moderate (landmark/heading) and 1 critical `select-name` on two pages.
- **Responsive overflow**: checked 7 widths (320, 375, 390, 430, 768, 1024, 1440) x 5 pages - **no horizontal page overflow**.
- **Load timing (local production build)**: /dashboard navigation 6978ms LCP 6408ms; /inventory navigation 7297ms LCP 6728ms. Slow locally; needs investigation (client-side data fetching). No improvement claimed yet.
- **BUG-004 browser-verified**: quotation draft shows Subtotal ₹70.00, GST ₹12.60, Grand total ₹82.60.
- **BUG-007 browser-verified**: return form shows "remaining 1" and pre-fills qty 1 after a partial return.
- **BUG-008 browser-verified**: cancelled MREQ approval history shows "cancelled", not "pending".
- Auth for tests is seeded through a minted tenant session (storageState) to avoid login rate limits; the real credential login was verified in the earlier run.
