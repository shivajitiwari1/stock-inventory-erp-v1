# Complete System Audit

Date: 2026-12-21
Project: stock-inventory-erp-v1
Status: PARTIAL - static audit + targeted functional verification; browser audit pending

## Architecture verified

- Next.js 16.2.6 App Router, React 19, TypeScript, Tailwind CSS.
- Supabase PostgreSQL (project `istsylxeyaslswkfbbwp`): `platform` schema for control data plus one `erp_tenant_<namespace>` schema per company (schema-per-company).
- Runtime data access through the least-privilege `erp_runtime` role; tenant selection is server-side from the session, never from client headers.
- Private Supabase Storage bucket `erp-documents` with company-prefixed object keys and authorized streaming / 60s signed URLs.
- Vercel hosting with GitHub auto-deploy.

## Modules discovered

28 module keys in `lib/modules.ts`: dashboard, masters, users, backup, support, notifications, approvals, warehouses, inventory, suppliers, mreq, pr, rfq, po, grn, mrn, gate-entry, quality, mis, mrtn, transfers, adjustments, counts, purchase-returns, invoices, dmr, reports, ocr.

## Tenants present

- `Acme Traders 5OCV0` (`co_43cce44fb8905458b7317086`)
- `ERP QA Sandbox 20261220` (`co_91bfb598218b7c55bae58cd1`)

No company or record was deleted during this audit.

## Executed evidence (local production build, real Supabase project)

| Check | Command / method | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | PASS (clean) |
| Production build | `npm run build` | PASS (Next.js 16.2.6) |
| API read audit | `node tests/web/api-read-audit.mjs` | 116 passed, 0 failed |
| Mandatory stock/return scenario | API + Supabase verification | 21 passed, 0 failed |
| File/document API | uploads, signed URL, IDOR, CSRF, traversal | 20 passed, 0 failed + missing-object 404 |
| DMR reconciliation API | mrn/material/vendor/exceptions/summary | 8 passed, 0 failed |
| DMR mapping with imported rows | synthetic batch vs GRN-00001 | 6 passed, 0 failed |
| OCR pipeline | image, PDF, scanned PDF, retry, cron | 14 passed + 6 passed, 0 failed |
| ESLint | `npm run lint` | FAIL on pre-existing backlog (674 errors, 195 warnings repo-wide); changed files clean |

## Not executed in this pass

- Playwright browser E2E (framework not installed in the project)
- Screenshots / video recordings / traces
- axe-core accessibility scan
- Responsive breakpoint matrix (320-1920px)
- Performance measurement (LCP/INP/CLS, API latency)
- Full 1,889-row DMR workbook import
- Backup restore drill
