# Production Readiness Report

Date: 2026-12-21
Project: stock-inventory-erp-v1
Status: NOT READY - release blockers remain

## Resolved or not reproducible

- BUG-001 invoice attachment 404 (verified 200; missing-object 404 hardened)
- BUG-002 DMR GRN/MRN mapping (verified with synthetic imported rows)
- BUG-003 MRN print IDs (code fixed, browser pending)
- BUG-004 quotation GST display (code fixed, browser pending)
- BUG-005 gate pass persistence (verified)
- BUG-006 issue status after returns (verified)
- BUG-007 eligible return quantity (code fixed, browser pending)
- BUG-008 cancelled MREQ approval history (code fixed, browser pending)

## Blockers

1. No Playwright browser E2E evidence for the core workflows.
2. No responsive / accessibility / contrast measurements.
3. No performance measurements.
4. Full 1,889-row DMR workbook import and restore drill not executed.
5. Pre-existing ESLint backlog.

Deployment of the fixes in this pass has not been made to production.


---

## Update 2026-12-21 - Playwright browser suite executed

Playwright 1.66.1 was installed with Chromium and real browser tests were executed against the local production build (`npm start` via Playwright webServer).

- chromium (Desktop Chrome): **7 passed**
- mobile-chromium (Pixel 5): **7 passed**

Covered: company admin login -> dashboard; 15 module pages with zero HTTP >= 500 responses and zero uncaught page errors; super-admin login page; mobile login layout; password visibility toggle (input type password -> text -> password); two password toggles on the reset page; MRN print resolving the warehouse name and PO number while never printing internal ids (BUG-003 verified in a real browser).

Artifacts: `playwright-report/` (HTML report), `test-results/` (trace, video and screenshot on failure) - both gitignored. Run with `npm run test:e2e` (or `npm run test:e2e:chromium`).

Still not covered: full procurement/inventory/OCR/DMR workflows through the browser, Super Admin MFA login, accessibility (axe) and the 320-1920px breakpoint matrix.
