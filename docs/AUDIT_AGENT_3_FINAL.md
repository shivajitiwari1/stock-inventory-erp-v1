# Audit Agent 3 - Final Independent Audit (merged tree)

- **Auditor:** Audit Agent 3 (read-only reviewer)
- **Date:** 2026-12-23
- **Baseline:** branch `main`, commit `0886ad8` (merge of agent1/agent2 branches), working tree with the integration changes restored from the stash.
- **Previous audit:** `docs/AUDIT_AGENT_3_FINDINGS.md` (baseline `369c4fd`, 13 HIGH / 8 MEDIUM / 6 LOW).
- **Scope:** every previous finding re-verified against the merged code, plus a fresh audit of the newly merged areas: labour billing, GST / consumption / project-cost reports, supplier invoices, quotations, DMR entries, stock issues, reservations, transfers, returns, adjustments, shared money/finance/classification helpers.
- **Read-only:** no implementation file, database or git state was modified. This file is the only write.

## Summary

| Severity | New findings | Previous findings still open |
|----------|--------------|------------------------------|
| CRITICAL | 1 | 0 |
| HIGH     | 0 | 3 (H9, H11, H12) |
| MEDIUM   | 6 | 4 (M3, M5, M6, M8) |
| LOW      | 10 | 4 (L1, L2, L4, L5) |

Previous audit: **16 FIXED**, **11 STILL PRESENT**, **0 NO LONGER APPLICABLE**.

The merge resolved the systemic "swallowed error as last transaction statement" failures that dominated the previous audit (H1-H4, H13) and aligned the migrations (H8). The remaining HIGH items are pre-existing platform issues: integer stock columns vs fractional posting (H12), double-quoted identifiers in `contractor-bills` (H11), and the tenant migration/template drift (H9 - `stock_ledger.binId` is still absent from `tenant.sql` while the stock engine always writes it). One new CRITICAL was found in the deployment path: the merged template alters `contractor_bills`/`labour_bills` without creating them, which makes `provision_tenant` fail for every new tenant (C1).

## Part A - Status of every previous finding

Legend: **FIXED** = verified corrected in the merged tree; **STILL PRESENT** = reproduced in merged code; **N/A** = no longer applicable.

| ID | Sev | Status | Location (merged tree) | Evidence |
|----|-----|--------|------------------------|----------|
| H1 | HIGH | **FIXED** | `app/api/stock-issues/route.ts:168-175`, `lib/inventoryClassification.ts:115-131` | `unitCostSnapshot` is no longer passed; only `binId` is written. The helper no longer catches errors (`await conn.query(...)` propagates). Migration `0070` and `tenant.sql:2243-2244` provide `binId`/`unitCostSnapshot`. |
| H2 | HIGH | **FIXED** | `lib/inventoryClassification.ts:126-130`; `material-returns/route.ts:163`; `purchase-returns/route.ts:145`; `stock-adjustments/route.ts:140` | The UPDATE fails loudly now, so an aborted transaction can never be followed by a successful-looking COMMIT. Classification columns exist in `0070` and `tenant.sql:2251-2268`. |
| H3 | HIGH | **FIXED** | `app/api/reservations/[id]/route.ts:92-117` | No `fulfilledByIssueId` write and no catch-fallback; status update is a single `UPDATE ... WHERE id = ?`. (`fulfilledByIssueId` now exists in `0070`, so the "not a column" comment at line 115 is stale - see N14.) |
| H4 | HIGH | **FIXED** | `app/api/stock-transfers/route.ts:82-87` | The swallowed `binId/toBinId` UPDATE is gone; the route inserts and re-selects on a healthy transaction. `0070`/`tenant.sql:2286-2287` now define the columns used by `stock-transfers/[id]`. |
| H5 | HIGH | **FIXED** | `app/api/reports/project-cost-summary/route.ts:29-35,65-73` | `projects.budget` replaced by a `cost_centres.budgetAmount` subquery; `po_items` replaced by `purchase_order_items` with `orderedQty * rate`. No silent zeroing remains. |
| H6 | HIGH | **FIXED** | `app/api/supplier-invoices/route.ts:82,155` | Supplier lookup now selects `gstNo, state`; company lookup selects `gstin, state`. |
| H7 | HIGH | **FIXED** | `app/api/labour-bills/route.ts:150-160` | INSERT is now 30 columns / 30 value expressions (29 placeholders + literal `'DRAFT'`) / 29 parameters - counted by hand and by the AST probe. |
| H8 | HIGH | **FIXED** | `database/tenant/` | Single `0058_quotation_finance.sql`; supplier-invoice finance merged into `0059`; one canonical `labour_bills` definition in `0061` (items keyed by `labourBillId` + `companyId`). No duplicate migration numbers. |
| H9 | HIGH | **STILL PRESENT** | `scripts/apply-supabase-schema.mjs:116-129`; `database/postgres/tenant.sql:1592-1609` | The additive list still stops at `0037`. `stock_ledger` still has no `binId` in the template (only `projectId` at `:2114`), while `services/stockService.ts:218` always inserts `binId`. A tenant provisioned from the template without `0042` cannot post any stock. The template also references tables it never creates - see C1. |
| H10 | HIGH | **FIXED** | `app/api/consumption/route.ts:22-41` | Every GROUP BY/ORDER BY key is qualified (`si.projectId`, `si.departmentId`, ...), so no ambiguity with the four joined master tables. |
| H11 | HIGH | **STILL PRESENT** | `app/api/contractor-bills/route.ts:13-18` | Still `w."woNo"`, `b."woId"`, `b."companyId"`, `b."billDate"`. Runtime probe of the real `lib/sql/rewrite.ts` produces `"w".'woNo'` / `"b".'companyId'` - invalid Postgres, GET always fails. |
| H12 | HIGH | **STILL PRESENT** | `database/postgres/tenant.sql:747-751` (`inventory` integer), `:123-127` (`bin_stock` integer), `:1620` (`stock_movements.quantity` integer), `:1674` (`stock_transfers.quantity` integer); `services/stockService.ts:34,181-206,212` | Posting still accepts any finite fractional `qtyDelta` and writes it into integer columns and `stock_movements.quantity`. A fractional receipt/issue fails with `22P02`. No migration changes these types. |
| H13 | HIGH | **FIXED** | `app/api/supplier-invoices/[id]/route.ts:109-134` | The payable insert has no catch; a failure now aborts the approval (comment at line 110). |
| M1 | MED | **FIXED** | `lib/inventoryClassification.ts:86-113` | Weighted cost is computed from `stock_ledger` receipts with `unitCost`, falling back to `products.price`; returns `null` when unknown. |
| M2 | MED | **FIXED** | `app/api/reservations/[id]/route.ts:70-90` | Fulfil now checks the issue's product/warehouse and that net issued quantity >= reserved quantity. |
| M3 | MED | **STILL PRESENT** | `app/api/supplier-invoices/route.ts:223-224,247-253`; `app/api/labour-bills/route.ts:111-127`; `app/api/quotations/route.ts:127,138-139`; `app/api/consumption/reports/route.ts:9,112` | Money is still multiplied in floating point (`quantity * rate`) before being converted through `roundMoney`; `Math.round(v*100)/100` is still used for report totals. `lib/money` exists and is used, but only after the float product. |
| M4 | MED | **FIXED** | `app/api/supplier-invoices/route.ts:239-244` | Unknown place of supply now zeroes the whole tax (`lineTax = 0`) so `taxAmount` equals the sum of GST components. |
| M5 | MED | **STILL PRESENT** | `app/api/supplier-invoices/route.ts:143-150`; `database/postgres/tenant.sql:1713-1737`, `database/tenant/0059_supplier_invoice_finance.sql` | Check-then-insert with no unique index on `supplier_invoices("companyId","invoiceNo")` (grep of every migration and the template finds none). |
| M6 | MED | **STILL PRESENT** | stock-issues, material-returns, purchase-returns, stock-adjustments, stock-transfers, reservations, quotations, supplier-invoices (POST), labour-bills (POST) | Searched each route folder for `audit`: no audit writes. Only DMR (`writeDmrAudit`), labour-bill `[id]`, supplier-invoice variance and GRN/contractor-bill/payables have them. |
| M7 | MED | **FIXED** | `app/api/reports/department-consumption/route.ts:22-51` | The string-patched fallback query is gone; a single parameterized query builds the WHERE clause. |
| M8 | MED | **STILL PRESENT** | `app/api/supplier-invoices/route.ts:294-339` | The fallback now only triggers on `42703`, but that error aborts the Postgres transaction, so the legacy insert always fails with `25P02`. The fallback remains dead code on Postgres. |
| L1 | LOW | **STILL PRESENT** | 37 files under `app/`, `lib/` | UTF-8 BOM found in e.g. `app/api/stock-issues/route.ts`, `app/api/material-returns/route.ts`, `app/api/reports/gst-summary/route.ts`, `app/labour-billing/page.tsx`, `lib/inventoryClassification.ts`, `lib/rbac.ts`. |
| L2 | LOW | **STILL PRESENT** | `app/api/reports/gst-summary/route.ts:29,64` | Default filter includes `DRAFT`/`SUBMITTED`; the note still says drafts appear only when explicitly filtered. |
| L3 | LOW | **FIXED** | `app/api/labour-bills/route.ts:19,49`; `lib/routePermissions.ts:52` | Handler and route rule both use page `po`. |
| L4 | LOW | **STILL PRESENT** | e.g. `app/api/grn/[id]/route.ts:113,117,220-225`; `app/api/stock-transfers/[id]/route.ts:220-225`; `app/api/quotations/[id]/route.ts:48,55,58,69` | Post-lock UPDATEs by `id` without `companyId`. Not exploitable with schema-per-company isolation. |
| L5 | LOW | **STILL PRESENT** | `lib/money.ts:24-38` | `toMinorUnits(value, decimals)` uses the 2dp scale for any `decimals` other than 4. |
| L6 | LOW | **FIXED** | `app/api/material-returns/route.ts:9` | The unused `pickInventoryClassification` import is gone. |

## Part B - New findings in merged / newly audited code

| ID | Sev | Area | Location | Summary |
|----|-----|------|----------|---------|
| C1 | CRITICAL | Deploy / provisioning | `database/postgres/tenant.sql:2201-2228`; `scripts/apply-supabase-schema.mjs:95-111,153-171`; `services/tenantProvisioning.ts:26-29` | Template alters `contractor_bills` and `labour_bills` which it never creates; `provision_tenant` executes the template as one statement, so provisioning a new tenant fails |
| N1 | MEDIUM | Data integrity | `app/api/stock-issues/[id]/route.ts:48,51-53` | PUT defaults `returnedQty` to 0 when omitted and never checks it against `quantity`; a partial API body can erase returns and post extra stock out |
| N2 | MEDIUM | Data correctness | `app/api/labour-bills/route.ts:150-160`; `database/tenant/0061_labour_bills.sql:32`; `lib/paymentReports.ts:131` | `labour_bills.totalAmount` is never written (defaults to 0), so the GST report shows 0 total for labour bills |
| N3 | MEDIUM | SQL integrity | `app/api/reservations/route.ts:93-95`; `app/api/dmr/entries/[id]/route.ts:300-302`; `app/api/supplier-invoices/[id]/route.ts:187-215`; `app/api/grn/route.ts:139-146` | Database errors still swallowed inside a transaction; the transaction stays aborted and later statements fail |
| N4 | MEDIUM | RBAC | `lib/tenantHandler.ts:26-28`; `app/admin/roles/page.tsx:19` | The gateway requires permission keys (`post`, `submit`, `reject`, `cancel`, `reverse`) that the role editor cannot grant - only ADMIN can perform them |
| N5 | MEDIUM | Audit | `lib/auditLog.ts:23-30`; `proxy.ts:18` | Audit actor is read from `x-user-id`, a header the proxy always rejects, so audit rows written via `writeAuditLog` have a null user |
| N6 | MEDIUM | SQL compat | `app/api/platform/project-requests/route.ts:37-38,132-134` | Double-quoted camelCase identifiers are rewritten to string literals; project activation INSERT is a syntax error and the list returns literal strings |
| N7 | LOW | SQL compat (latent) | `lib/stockAllocation.ts:60,88` | Same double-quote bug; the module is currently unused |
| N8 | LOW | GST | `app/api/supplier-invoices/route.ts:231-235`; `app/api/labour-bills/route.ts:115`; `app/api/reports/gst-summary/route.ts:36,49-53`; `lib/gst.ts:160-161` | UTGST is never produced (no UT context passed, `isUnionTerritory: false` hard-coded in labour bills), the supplier-invoice route folds UTGST into `sgstAmount`, and the GST summary does not report UTGST |
| N9 | LOW | Audit | `app/api/labour-bills/[id]/route.ts:94-95` | Audit is written outside the transaction and failures are swallowed by `writeAuditLog` |
| N10 | LOW | Segregation of duties | `app/api/dmr/entries/[id]/route.ts:240-242` | DMR approve has no self-approval check (labour bills and supplier invoices block the creator) |
| N11 | LOW | RBAC consistency | `lib/routePermissions.ts:65`; `app/api/consumption/reports/route.ts:23` | `/api/consumption/reports` is mapped to page `stock-issues`/module `mis`, but the handler requires `reports` permission |
| N12 | LOW | Error visibility | `app/api/reports/cost-centre-budget-vs-actual/route.ts:27-31` | The cost-centre master query is `.catch(() => [])`, so a schema error silently empties the budget side of the report |
| N13 | LOW | Error visibility | `app/api/dmr/entries/route.ts:26-37` | The list query falls back on any error, hiding real failures |
| N14 | LOW | Audit | `app/api/reservations/[id]/route.ts:114-117` | The comment claims the fulfilment is recorded in the audit trail, but no audit row is written; `fulfilledByIssueId` is now available in `0070` but unused |
| N15 | LOW | Idempotency | `app/api/stock-issues/[id]/route.ts:101,115,127` | Idempotency scopes include the request timestamp (`now`), so a retried PUT posts again instead of being deduplicated |
| N16 | LOW | Validation | `app/api/stock-transfers/route.ts:69,77-79` | `productId` can be inserted as `''` when `productName` does not resolve; the transfer later cannot be dispatched |

### C1 - `tenant.sql` alters tables it never creates; new tenant provisioning fails
`database/postgres/tenant.sql:2201-2228` contains
```sql
ALTER TABLE "contractor_bills" ADD COLUMN IF NOT EXISTS "departmentId" ...;
...
ALTER TABLE "labour_bills" ADD COLUMN IF NOT EXISTS "billNo" ...;
```
but `contractor_bills` (created by `database/tenant/0052_work_orders.sql`) and `labour_bills` (created by `0061_labour_bills.sql`) are never created in the template. A scripted check of every `ALTER TABLE` / `CREATE INDEX` target against every `CREATE TABLE` in `tenant.sql` returns exactly these two missing tables (13 ALTERs + 4 indexes for `contractor_bills`, 7 ALTERs + 2 indexes for `labour_bills`).

`scripts/apply-supabase-schema.mjs:95-111` stores this file as the version-23 tenant template, and `platform.provision_tenant` (`:153-171`) runs it with a single `EXECUTE ddl;` inside a `SECURITY DEFINER` function. `services/tenantProvisioning.ts:26-29` calls that function in the company-creation transaction. PostgreSQL aborts the whole `EXECUTE` at the first missing relation, so once this template is deployed, **creating any new tenant fails**. It also means the `contractor-bills`, `work-orders` and `labour-bills` tables do not exist on a freshly provisioned tenant at all.

**Fix:** add the missing `CREATE TABLE` definitions (from `0052` and `0061`) to `tenant.sql` (or make the whole template mirror the migrations), and add a template check that every referenced relation exists.

### N1 - Stock issue PUT can wipe returned quantity and over-issue stock
`app/api/stock-issues/[id]/route.ts:48`
```ts
const returnedQty = Number(body.returnedQty ?? 0);
```
When a client omits `returnedQty`, an issue that already had returns gets `returnedQty = 0`. `delta = newNetOut - oldNetOut` becomes positive and `postStockEvent` is called with `qtyDelta: -delta`, issuing the returned stock a second time. The UI edit form always sends the field (`app/stock-issues/page.tsx:317`), so this is an API-contract bug rather than a UI one. There is also no `returnedQty <= quantity` check in PUT (the POST has one).
**Fix:** `Number(body.returnedQty ?? existing.returnedQty)` and reject `returnedQty > qty`.

### N2 - Labour bill `totalAmount` is never written
`app/api/labour-bills/route.ts:150-160` inserts 30 columns but not `totalAmount`; `database/tenant/0061_labour_bills.sql:32` defines it `NOT NULL DEFAULT 0`. `lib/paymentReports.ts:131` reads `COALESCE(l.totalAmount, l.grossAmount + l.taxAmount)` - because the column is 0 (not NULL) the fallback never applies and the GST report shows a zero total for every labour bill while the tax components are correct.
**Fix:** insert `totalAmount = gross + tax` (or change the report to `CASE WHEN totalAmount > 0 THEN totalAmount ELSE grossAmount + taxAmount END`).

### N3 - Database errors still swallowed inside transactions
Four locations remain in the merged tree:
- `app/api/reservations/route.ts:93-95` - `UPDATE stock_reservations SET projectId` in `try/catch`; the next statement is `applyInventoryClassificationColumns` on the same connection.
- `app/api/dmr/entries/[id]/route.ts:300-302` - `UPDATE grn_receipts SET projectId` in `try/catch`; followed by the `grn_items` inserts.
- `app/api/supplier-invoices/[id]/route.ts:187-215` - `mark-paid` catches `42P01/42703` and continues; the following `UPDATE supplier_invoices SET status = 'PAID'` then runs on an aborted transaction.
- `app/api/grn/route.ts:139-146` - classification UPDATE catch inside the GRN creation transaction.

On PostgreSQL the failed statement aborts the transaction and the later statement fails with `25P02`, so the "fallback" never works and the request ends in a 500 (never a silent success). With the current schema the columns exist, so this is a latent failure mode, not an everyday one.
**Fix:** remove the catches (or use `SAVEPOINT`/`ROLLBACK TO SAVEPOINT` if the column is genuinely optional).

### N4 - Gateway requires permission keys the role editor cannot grant
`lib/tenantHandler.ts:26-28`
```ts
if(['submit','approve','reject','post','reverse','cancel','issue','dispatch','receive'].includes(body.action))action=body.action
...
if(/^\/api\/(stock-issues|stock-transfers|supply-receipts|stock-adjustments|material-returns|purchase-returns)\b/.test(p))check(can(c.user,rule.page,'post'))
```
`can()` requires `permissions[page][action] === true` (`lib/rbac.ts:27-33`), and the only permission editor exposes `['view','add','edit','approve','delete']` (`app/admin/roles/page.tsx:19`). A non-ADMIN user therefore can never POST stock issues/transfers/adjustments/returns (`post`), submit/reject/cancel documents whose handlers use those actions, or reverse a transfer. `approve` works because it is in the list.
**Fix:** either derive these from the existing actions (e.g. `post` from `edit`, `submit` from `edit`, `reject` from `approve`) or add the actions to the role editor.

### N5 - Audit entries have no actor
`lib/auditLog.ts:23`
```ts
const userId = request.headers.get('x-user-id')
```
`proxy.ts:18` rejects any request carrying an `x-user-*` header (`403 Untrusted identity headers`), so the header is never present and every `writeAuditLog` row stores `userId = null`, `userName = null` (contractor bills, payables, warehouses, work orders, labour bills, ...).
**Fix:** read the actor from the authenticated context (`getAuthUser(request)` / `context().user`) instead of a header.

### N6 - Platform project-request routes use double-quoted identifiers
`app/api/platform/project-requests/route.ts:37-38,132-134`
Runtime rewrite probe of the real `lib/sql/rewrite.ts`:
```
IN : SELECT id, ..., "isDefault", "projectType" FROM projects WHERE companyId = ? ORDER BY "isDefault" DESC
OUT: SELECT "id", ..., 'isDefault', 'projectType' FROM "erp_tenant_demo"."projects" WHERE "companyId" = $1 ORDER BY 'isDefault' DESC
```
The list silently returns literal strings instead of the project columns, and the activation INSERT (`INSERT INTO projects (..., "projectType", ...)`) is a Postgres syntax error, so activating a project request always fails.
**Fix:** remove the double quotes; the catalog canonicalizes bare `isDefault`, `projectType`, etc.

## Suspected / needs verification

- **S1 - Which migrations are applied to the live tenant schemas.** The task statement says `0058` and `0070` were applied. If that is the complete list, several merged routes still lack their columns at runtime:
  - `POST /api/supplier-invoices` needs `0059` (taxProfileId, cgst/sgst/igst, supplierGstin, ...). Without it the extended insert fails with `42703`, the transaction aborts, and the legacy fallback (M8) fails with `25P02` -> every invoice creation returns 500.
  - `POST/GET /api/labour-bills` needs `0061` (the `labour_bills` / `labour_bill_items` tables). Without it every call fails with `42P01`.
  - `POST /api/quotations` needs `0058` (applied).
  - Stock posting needs `0042` (`stock_ledger.binId`), which is not part of `0070` and is not in the template (H9).
  I could not query the database (read-only mission), so I cannot confirm which of these are live. If only `0058` and `0070` are applied, the supplier-invoice and labour-bill POSTs are HIGH runtime failures.
- **S2 - `stock_ledger.binId` on the live schemas.** The code always writes it (`services/stockService.ts:218`); the template and deploy script do not provide it. If the live schemas never received `0042`, every stock posting fails with `42703`. Not verifiable from the repo.
- **S3 - Role permission data.** N4 assumes no role's stored JSON contains `post`/`submit`/... keys. Nothing in the repo seeds them, but existing tenant data could contain them (I could not inspect the database).
- **S4 - Silent-rollback mechanics.** The conclusion that `COMMIT` on an aborted transaction rolls back silently follows from PostgreSQL behaviour and `lib/sql/index.ts`; no live reproduction was run.

## Clean areas verified

- **Company isolation (new code):** every tenant query in the audited routes is scoped by `companyId` (or by a company-scoped parent document that was loaded first with `companyId`). Detail queries by `invoiceId`/`quotationId`/`entryId` are always preceded by an ownership check of the header. GRN/PO/supplier/warehouse/product references are validated against the caller's company.
- **Route authorization (deny by default):** all 143 API routes either match a rule in `API_ROUTE_RULES`/`API_AUTH_ONLY` or are public/auth/platform endpoints handled outside `tenantHandler` (the `/api/admin/*` ones are blocked at the proxy for every caller). Every new page path (`/labour-billing`, `/consumption/reports/**`) matches a `PAGE_ROUTE_RULES` prefix; unmatched pages (e.g. `/upload-receipt`, `/admin/ocr`, `/admin/website`, `/companies`) are unreachable, which is the intended deny-by-default behaviour.
- **CSRF / origin:** unchanged (`lib/session.ts:26-62`) - Origin check on writes plus the HMAC `x-erp-csrf` header. All new mutating routes go through `tenantHandler`.
- **Private documents:** the file route is unchanged by this merge; the new routes only return document metadata, and download still goes through the company-scoped `/api/files/[...path]` ownership check.
- **SQL injection:** every `${...}` in the new SQL is a fixed fragment (whitelisted column map, `conditions.join(' AND ')`, placeholder joins, fixed table name in `supplier-invoices/route.ts:137`, fixed dimension strings in `consumption/reports`). No request value is interpolated.
- **INSERT column/value/placeholder/parameter consistency:** AST probe over 1138 TS files / 396 INSERT statements in the merged tree - 0 mismatches (the two apparent hits are dynamic template-literal column lists that are correct by construction: `app/api/dmr/import/route.ts:390`, `lib/rateLimit.ts:54`). The old agent1 labour-bill mismatch only survives in the stale copy under `tmp/agent1-app`.
- **Migration safety (0058, 0059, 0060, 0061, 0063-0067, 0070):** additive and idempotent (`ADD COLUMN IF NOT EXISTS`, `CREATE TABLE/INDEX IF NOT EXISTS`, guarded `DO $$` backfills with `COALESCE`/`IS NULL`); no `DROP`, `TRUNCATE` or `DELETE`.

## Method

- Re-read the previous findings file and checked each finding against the merged working tree (not the old worktrees).
- Full file reads of every newly merged route/helper in scope, plus `git log`/`git status`/`git diff --stat` to separate committed merge content from the integration changes restored from the stash.
- Schema checks against `database/postgres/tenant.sql` and every file in `database/tenant/`.
- Custom AST probe (TypeScript compiler API from the repo's `node_modules`, script in the session temp folder) for INSERT column/value/placeholder/parameter counts.
- Runtime probe of the real `lib/sql/rewrite.ts` (transpiled with the repo's TypeScript) to prove how double-quoted identifiers are rewritten.
- Scripted enumeration of `app/api/**/route.ts` against `API_ROUTE_RULES`, and of `app/**/page.tsx` against `PAGE_ROUTE_RULES`.
- PowerShell sweeps for double-quoted camelCase identifiers, `${}` SQL interpolation, `catch` blocks inside transactions, BOMs, and audit logging per route folder.
