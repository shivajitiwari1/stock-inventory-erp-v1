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


---

# Canonical Bug Fix Report - 2026-12-21

Canonical path: `docs/BUG_FIX_REPORT.md`. Severity: P1 = critical business function, P2 = functional/UI, P0 = security/data.

| Bug ID | Module | Severity | Reproduction | Root cause | Solution | Changed files | Regression result | Status |
|---|---|---|---|---|---|---|---|---|
| BUG-001 | Documents / GRN attachments | P1 | Open GRN-00001 attachment invoice-SC-2026-0412.png -> 404 | Storage failures masked as 404; missing object returned 500 | Typed 404 for missing object, 500 for outage; kept company-scoped ownership check | lib/storage.ts | File API 20/20 + missing-object 404 | FIXED - verified |
| BUG-002 | DMR mapping | P1 | /dmr/mapping reported GRN table unavailable | GRN only joined through the live MRN row | Join grn_receipts.mrnNo to legacy MRN directly, company-scoped | app/api/dmr/reconciliation/route.ts | DMR 8/8 + synthetic 6/6 | FIXED - verified |
| BUG-003 | MRN print | P2 | MRN print showed warehouse ID | Print template rendered internal ids | Resolve warehouse/PO names, archived/unavailable states; removed product id from gate pass | app/grn/[id]/mrn/page.tsx, app/po/[id]/invoice/page.tsx, app/stock-transfers/[id]/gate-pass/page.tsx | Playwright MRN print test | FIXED - browser verified |
| BUG-004 | Supplier quotation | P2 | Draft total showed 70 while saved total was 82.60 | Draft summed pre-tax amounts with one unlabeled total | Subtotal/GST/Grand total using the same rounding as the API | app/quotations/page.tsx | Playwright quotation draft test | FIXED - browser verified |
| BUG-005 | Material issue slip | P2 | Gate pass not displayed after saving | POST /api/stock-issues ignored the gatePass field | Persist gatePass into purpose; include returnedQty on create | app/api/stock-issues/route.ts | Stock scenario 21/21 | FIXED - API verified |
| BUG-006 | Material issue / return | P1 | Issue stayed Issued after full return | Return route updated returnedQty but not status | Set Partially/Fully Returned from cumulative returned qty | app/api/material-returns/route.ts | Stock scenario 21/21 | FIXED - API verified |
| BUG-007 | Material return form | P2 | Form showed original issued qty | Issue list cached once; option showed issued qty only | Refresh list on open; show remaining; eligible prefill | app/material-return/page.tsx | Playwright return eligible test | FIXED - browser verified |
| BUG-008 | MREQ approval history | P2 | Cancelled MREQ showed pending steps | UI ignored the approval request status | Render cancelled/skipped from request status | app/mreq/page.tsx | Playwright cancelled MREQ test | FIXED - browser verified |

Build and regression: `tsc` PASS, `npm run build` PASS, API audit 116/116.

---

## BUG-NAV-001 - slow sidebar tab switching

- Module: application shell / navigation. Severity: P2.
- Root cause: `prefetch={false}` on all sidebar `next/link` links forced the route chunk to download after the click; each page also refetches its data on mount.
- Solution: enabled Next.js prefetching (d603925); added immediate route loader and global loading bar (abd803c).
- Changed files: components/Sidebar.tsx, components/AppShell.tsx, components/GlobalLoadingBar.tsx, app/loading.tsx, app/globals.css.
- Regression: tsc and production build pass; existing Playwright suite passes.
- Status: FIXED (code). Navigation timing measurement pending - no before/after numbers claimed.

---

## BUG-009 - Gate Entry attachment migration did not reach tenant schemas

- Module: database migrations / Supabase Management API. Severity: P1.
- Reproduction: `node scripts/apply-supabase-schema.mjs --api` failed before applying tenant migrations; the Management API reported a syntax error at the tenant template insert. A later direct run confirmed the template statement itself was valid, so the script was hardened to skip the template write when the stored checksum already matches.
- Root cause: the script always re-sent the full 90KB tenant template on every run, and the additive migration loop had not been reached because of the earlier failure.
- Solution: added checksum comparison for `platform.schema_template`, SQL-literal/identifier helpers for migration IDs and schema names, and idempotent application of `database/tenant/0026_gate_entry_attachments.sql` to each `erp_tenant_*` schema.
- Changed files: scripts/apply-supabase-schema.mjs, database/tenant/0026_gate_entry_attachments.sql.
- Regression: `node scripts/apply-supabase-schema.mjs --api` completed and recorded `0026` for both tenant schemas.
- Status: FIXED - verified.

## BUG-010 - Gate Entry attachment FK missing in second tenant schema

- Module: tenant database schema. Severity: P2.
- Reproduction: post-migration verification showed the FK present in one tenant schema and missing in the other.
- Root cause: `0026` checked `pg_constraint.conname` globally; because the constraint name already existed in the first schema, the second schema skipped the `ADD CONSTRAINT`.
- Solution: added additive corrective migration `database/tenant/0027_gate_entry_attachment_fk.sql`, which checks `conrelid = to_regclass('gate_entry_attachments')` so the check is schema-local. Added it to the migration runner.
- Changed files: database/tenant/0027_gate_entry_attachment_fk.sql, scripts/apply-supabase-schema.mjs.
- Regression: both tenant schemas now report `fk_present: 1`.
- Status: FIXED - verified.

## BUG-011 - Uploaded documents not visibly downloadable in detail views

- Module: GRN / Supplier Invoices UI. Severity: P2.
- Reproduction: GRN attachment rows exposed only a lowercase `view` link; Supplier Invoice detail had no Supporting Documents section even though the list showed a `Docs` count.
- Root cause: Supplier Invoices stored the uploaded file against the linked GRN attachment store but never fetched that store in the detail view; GRN did not render a download link.
- Solution: added a Download link in GRN attachments; Supplier Invoice detail now fetches `/api/grn/:grnId/attachments` and renders View/Download with metadata.
- Changed files: app/grn/page.tsx, app/supplier-invoices/page.tsx.
- Regression: `npx tsc --noEmit` PASS; `npm run build` PASS. Browser click-through of the new links is pending.
- Status: FIXED (code) - browser verification pending.
