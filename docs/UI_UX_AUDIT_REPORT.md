# UI/UX Audit Report

Date: 2026-12-21
Project: stock-inventory-erp-v1
Status: PARTIAL - targeted improvements only; full audit pending

## Improvements implemented

- Password fields: always-visible inline SVG eye toggle; native browser decorations suppressed; leading lock icon kept above the input.
- Auth pages: forgot-password and reset-password now match the login design (gradient backdrop, brand card, consistent footer spacing).
- OCR page: live progress bar, attempt counter and Process now / Retry OCR action.
- Tables: global sortable headers; print templates resolve master-data names.

## Not executed

Full visual audit of every page in dark/light mode, contrast measurement, typography standardization, sidebar/menu review, form consistency review, chart review, axe-core accessibility scan, keyboard/screen-reader testing.


---

## Update 2026-12-21 - Playwright browser suite executed

Playwright 1.66.1 was installed with Chromium and real browser tests were executed against the local production build (`npm start` via Playwright webServer).

- chromium (Desktop Chrome): **7 passed**
- mobile-chromium (Pixel 5): **7 passed**

Covered: company admin login -> dashboard; 15 module pages with zero HTTP >= 500 responses and zero uncaught page errors; super-admin login page; mobile login layout; password visibility toggle (input type password -> text -> password); two password toggles on the reset page; MRN print resolving the warehouse name and PO number while never printing internal ids (BUG-003 verified in a real browser).

Artifacts: `playwright-report/` (HTML report), `test-results/` (trace, video and screenshot on failure) - both gitignored. Run with `npm run test:e2e` (or `npm run test:e2e:chromium`).

Still not covered: full procurement/inventory/OCR/DMR workflows through the browser, Super Admin MFA login, accessibility (axe) and the 320-1920px breakpoint matrix.
