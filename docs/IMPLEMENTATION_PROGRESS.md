# Implementation Progress

## 2026-12-20 - Prioritized bug-fix pass (local only, no deploy)

### Completed (with evidence)
- BUG-001/002/006: Fixed Postgres-incompatible platform summary/billing SQL in `lib/platformRead.ts` (`sum(boolean)` -> conditional sum; safe billing date filter). Local probes now return 200 for `/api/platform/dashboard`, `/api/platform/companies/{id}/dashboard`, `/api/platform/billing`.
- BUG-003/004/008: Fixed inventory total drift root cause in `services/stockService.ts` (totalQuantity recomputed from post-delta bucket values inside locked transaction). Reconciled existing tenant inventory rows from `stock_ledger` for QA and Acme tenants. Inventory/valuation now consistent.
- BUG-005: Fixed module override request to include company-code `confirm` (`components/PlatformPanel.tsx`). Verified API: missing/wrong confirm 400; correct confirm succeeds (or returns legitimate 409 when outstanding work exists). QA state restored.
- BUG-007: Valuation endpoint returns 200 locally; totals match reconciled inventory.
- BUG-009: Quotation totals now GST-inclusive; comparison shows pre-tax and GST-inclusive totals; QA SQ-00001/SQ-00002 totals corrected to 22420/21535.
- BUG-010: Quotation comparison empty state now gives actionable guidance + RFQ link.
- Build/tests: `npm run build` PASS; `node tests/web/api-read-audit.mjs` PASS (116/116).

### Evidence
- See `docs/BUG_FIX_IMPLEMENTATION_REPORT.md`.

### Not completed / blocked / next
- BUG-011 procurement traceability end-to-end enforcement and UI flow review.
- BUG-012 backup worker/restore/retention drill (Vercel/Supabase runtime verification).
- Full DMR workbook/import/exception/reconciliation/report suite.
- Security audit (tenant isolation/IDOR/RBAC/CSRF/upload/session/rate-limit) with evidence.
- Performance before/after measurements.
- Playwright role-based E2E (Super Admin, Company Admin, checker, restricted staff, other tenant, unauthenticated) with screenshots/videos.
- Production deploy not authorized; local fixes not yet live on Vercel.
- Follow-up: BUG-011 partial (GRN over-receipt guard, PO quotation prefill + company scoping, PR-vs-MREQ remaining qty guard). BUG-012 partial (backup cron route + vercel cron; local VERIFIED backup job evidence). Full traceability schema/state machine + restore/retention drill still pending.
- Follow-up 2: BUG-011 line-level links added (PR->RFQ->quotation->PO); remaining-qty caps enforced; tenant schema additive migration applied; password field native browser icon decorations suppressed so only the app eye toggle shows.


---

## 2026-12-21 - full audit pass (partial)

- Fixed BUG-005 (gate pass persisted), BUG-006 (issue status on return), BUG-007 (eligible return qty freshness), BUG-008 (cancelled MREQ history display). Commit ce2c28d.
- Mandatory stock/return scenario: 21/21 PASS; inventory equals ledger.
- Re-verified BUG-001 (file API 20/20) and BUG-002 (DMR 8/8 + 6/6).
- OCR pipeline verified earlier (14/14 + 6/6), deployed 91da73d.
- tsc PASS, build PASS, API audit 116/116.
- Pending: Playwright browser E2E, responsive/a11y/performance measurement, full DMR workbook, restore drill.


---

## Update 2026-12-21 - Playwright browser suite executed

Playwright 1.66.1 was installed with Chromium and real browser tests were executed against the local production build (`npm start` via Playwright webServer).

- chromium (Desktop Chrome): **7 passed**
- mobile-chromium (Pixel 5): **7 passed**

Covered: company admin login -> dashboard; 15 module pages with zero HTTP >= 500 responses and zero uncaught page errors; super-admin login page; mobile login layout; password visibility toggle (input type password -> text -> password); two password toggles on the reset page; MRN print resolving the warehouse name and PO number while never printing internal ids (BUG-003 verified in a real browser).

Artifacts: `playwright-report/` (HTML report), `test-results/` (trace, video and screenshot on failure) - both gitignored. Run with `npm run test:e2e` (or `npm run test:e2e:chromium`).

Still not covered: full procurement/inventory/OCR/DMR workflows through the browser, Super Admin MFA login, accessibility (axe) and the 320-1920px breakpoint matrix.
