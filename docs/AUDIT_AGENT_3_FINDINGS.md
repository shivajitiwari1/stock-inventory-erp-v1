# Audit Agent 3 - Independent Findings

- **Auditor:** Audit Agent 3 (read-only reviewer)
- **Date:** 2026-12-23
- **Baseline commit:** `369c4fd` (main)
- **Trees reviewed:**
  - `[main]` `E:\Demo Website\Stock Inventory Management\stock-inventory-erp-v1` (working tree, uncommitted integration work)
  - `[agent1]` `E:\Demo Website\Stock Inventory Management\stock-erp-agent1` (branch `agent1/procurement-finance`)
  - `[agent2]` `E:\Demo Website\Stock Inventory Management\stock-erp-agent2` (branch `agent2/inventory-ops`)
- **Note:** Both agents were still writing while this audit ran. Every finding below was verified against the files as they existed at audit time; re-check after the final merge.

## Summary

| Severity | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH     | 13 |
| MEDIUM   | 8 |
| LOW      | 6 |

Most HIGH findings share one root cause: code that writes to columns which no migration has created, combined with fallback code that swallows database errors. In PostgreSQL a failed statement aborts the whole transaction, so a swallowed error either breaks the request (`25P02 current transaction is aborted`) or, when it happens last, makes `COMMIT` silently roll back all prior writes while the API still reports success.

## Findings table

| ID | Sev | Area | Location | Summary |
|----|-----|------|----------|---------|
| H1 | HIGH | Data integrity | [agent2] `app/api/stock-issues/route.ts:163` + `lib/inventoryClassification.ts:117-134` | Writes `unitCostSnapshot`, a column that exists nowhere; stock-issue creation always fails |
| H2 | HIGH | Data integrity | [agent2] `app/api/material-returns/route.ts:160`, `app/api/purchase-returns/route.ts:145`, `app/api/stock-adjustments/route.ts:140` | Swallowed error as last statement in tx: COMMIT silently rolls back postings, API returns success |
| H3 | HIGH | Data integrity | [agent2] `app/api/reservations/[id]/route.ts:101-105` | Writes `fulfilledByIssueId` (no column); fallback UPDATE runs on aborted tx; release/cancel/fulfill all fail |
| H4 | HIGH | Data integrity | [agent2] `app/api/stock-transfers/route.ts:82` | `UPDATE ... SET binId, toBinId` (no such columns) then SELECT on aborted tx; transfer creation fails |
| H5 | HIGH | Correctness | [agent2] `app/api/reports/project-cost-summary/route.ts:26`, `:55` | `projects.budget` and table `po_items` do not exist; report 503s / committed cost always 0 |
| H6 | HIGH | Correctness | [agent1] `app/api/supplier-invoices/route.ts:82` | Queries `suppliers.gstin`/`stateCode` which do not exist; supplier invoice POST always fails |
| H7 | HIGH | SQL integrity | [agent1] `app/api/labour-bills/route.ts:103-105` | INSERT: 29 columns vs 30 values; 29 placeholders vs 28 params; POST always fails |
| H8 | HIGH | Schema/merge | [main] `database/tenant/0058-0061` vs [agent1] `database/tenant/0058_supplier_invoice_finance_fields.sql` | Duplicate migration number and two incompatible `labour_bills`/`labour_bill_items` definitions |
| H9 | HIGH | Schema/deploy | [main] `scripts/apply-supabase-schema.mjs:116-129`, `database/postgres/tenant.sql` | Migrations 0038-0067 never applied to existing tenants; `stock_ledger.binId` missing from template while runtime inserts it |
| H10 | HIGH | Correctness | [main] `app/api/consumption/route.ts:20-36`, `:83` | Ambiguous `GROUP BY projectId/departmentId/workLocationId` against 4 joined master tables; 3 groupings 503 |
| H11 | HIGH | SQL compat | [main] `app/api/contractor-bills/route.ts:15-21` | Double-quoted camelCase identifiers mangled by rewrite layer into string literals; GET 503 (pre-existing) |
| H12 | HIGH | Data integrity | `services/stockService.ts:34,181-206`; [main] `database/postgres/tenant.sql:118-131,743-756,1620,1674` | Stock quantities are `integer` columns while posting accepts fractional qty; fractional receipt/issue fails |
| H13 | HIGH | Data integrity | [agent1] `app/api/supplier-invoices/[id]/route.ts:109-137` | Payable insert swallowed inside tx; COMMIT silently rolls back; API reports APPROVED while status unchanged |
| M1 | MED | Correctness | [agent2] `lib/inventoryClassification.ts:88-115` | Weighted-average cost queries nonexistent `inventory.unitCost`, silently falls back to product master price |
| M2 | MED | Data integrity | [agent2] `app/api/reservations/[id]/route.ts:60-101` | `fulfill` accepts any issueId and releases the whole reservation; reserved stock can silently disappear |
| M3 | MED | Money | [main] `app/api/supplier-invoices/route.ts:173-177`; `app/api/quotations/route.ts` line amounts; [agent1] `app/api/labour-bills/route.ts:76-83` | Money multiplied/accumulated as float before rounding instead of `lib/money` fixed point |
| M4 | MED | GST | [agent1] `app/api/supplier-invoices/route.ts:238-247` | Unknown place of supply: flat tax charged to `taxAmount` but all GST components stay 0 |
| M5 | MED | Billing | [main] `app/api/supplier-invoices/route.ts:140-148`; `database/postgres/tenant.sql:1713-1737` | Duplicate invoice-number guard is check-then-insert with no unique index (race allows duplicates) |
| M6 | MED | Audit | `[main]` `app/api/stock-issues`, `material-returns`, `reservations`, `purchase-returns`, `stock-adjustments`, `stock-transfers`, `supplier-invoices`, `labour-bills` | Mutations of stock/finance documents write no audit entries (only GRN, payables, contractor-bills do) |
| M7 | MED | Correctness | [agent2] `app/api/reports/department-consumption/route.ts:62-64` | Fallback SQL leaves an unclosed paren and mismatched params when `projectId` filter is set |
| M8 | MED | SQL integrity | [agent1] `app/api/supplier-invoices/route.ts:295-335` | "Extended insert, else legacy fallback" pattern cannot work on Postgres (tx aborted after first error) |
| L1 | LOW | Style/tooling | [agent2] modified files (e.g. `app/api/stock-issues/route.ts:1`) | UTF-8 BOM prepended to edited TS files |
| L2 | LOW | Docs | [agent1] `app/api/reports/gst-summary/route.ts:29,64` | Default status filter includes DRAFT while note says drafts only when filtered |
| L3 | LOW | RBAC | [agent1] `app/api/labour-bills/route.ts:18,44` vs `lib/routePermissions.ts:52` | Route rule requires page `po`, handler requires `contractors` permission |
| L4 | LOW | Defense in depth | e.g. [main] `app/api/grn/[id]/route.ts:116-118` | Some post-lock UPDATEs omit `companyId` (schema-per-company makes this not exploitable today) |
| L5 | LOW | Money API | [agent1] `lib/money.ts:24-38` | `toMinorUnits` silently uses 2dp for any `decimals` other than 2/4 |
| L6 | LOW | Hygiene | [agent2] `app/api/material-returns/route.ts:9` | Unused import `pickInventoryClassification` |

## Detailed findings

### H1 - `unitCostSnapshot` column does not exist; stock issue creation always fails
**Tree:** agent2
**Files:** `app/api/stock-issues/route.ts:163-169`, `lib/inventoryClassification.ts:117-134`

Evidence:
```ts
await applyInventoryClassificationColumns(conn, 'stock_issues', id, user.companyId, {
  ...classification,
  projectId: issueProjectId,
}, {
  unitCostSnapshot: await getWeightedAvgCost(conn, user.companyId, productId),
  binId,
});
```
`applyInventoryClassificationColumns` builds `UPDATE stock_issues SET ..., unitCostSnapshot = ?, binId = ? WHERE id = ? AND companyId = ?`. A repo-wide search for `unitCostSnapshot` returns no schema, migration or `tenant.sql` definition. The helper wraps the query in `try { } catch { }` (lines 129-133). PostgreSQL aborts the transaction on the failed UPDATE, so the following `postStockEvent` (the stock posting right below) fails with `25P02 current transaction is aborted` and the request returns 500. Even if the column existed, one missing column would discard all other classification values.

**Fix:** drop `unitCostSnapshot` from this call (the cost is already snapshotted on `stock_ledger.unitCost`), or add a migration for it; and remove the catch-all around the UPDATE so failures are visible.

### H2 - Swallowed error as last statement silently rolls back stock postings while API returns success
**Tree:** agent2
**Files:** `app/api/material-returns/route.ts:160`, `app/api/purchase-returns/route.ts:145`, `app/api/stock-adjustments/route.ts:140` (helper: `lib/inventoryClassification.ts:129-133`)

Evidence: in these routes `applyInventoryClassificationColumns(...)` is the last statement inside `withTransaction`. The columns it writes (`projectId`, `departmentId`, `workLocationId`, `costCentreId`) only exist after migrations 0064-0066, which are neither in `database/postgres/tenant.sql` nor applied by the deploy script (see H9). When the UPDATE fails, the helper catches the error, the transaction callback returns normally, and `withTransaction` calls `COMMIT`. In PostgreSQL a `COMMIT` on an aborted transaction silently performs `ROLLBACK` (no error), so every `postStockEvent` already executed is discarded while the route returns `201 { id, docNo, ... }`. `lib/sql/index.ts:61` `commit()` merely awaits `COMMIT`, so nothing detects this.

**Fix:** never swallow database errors inside a transaction. Either let the error propagate (correct 500), or wrap the optional UPDATE in a `SAVEPOINT`/`ROLLBACK TO SAVEPOINT`. Apply the migrations before shipping the routes.

### H3 - `fulfilledByIssueId` missing: reservation release/cancel/fulfill all fail
**Tree:** agent2
**File:** `app/api/reservations/[id]/route.ts:101-105`

Evidence:
```ts
try {
  await conn.query('UPDATE stock_reservations SET status = ?, fulfilledByIssueId = ? WHERE id = ?', [status, issueId ?? null, id]);
} catch {
  await conn.query('UPDATE stock_reservations SET status = ? WHERE id = ?', [status, id]);
}
```
`stock_reservations` has no `fulfilledByIssueId` column (`tenant.sql` search finds only `releasedQty`); Agent 2's own progress doc (`docs/AGENT_2_INVENTORY_PROJECT_PROGRESS.md:125`) lists the required `ALTER TABLE` as pending. The first UPDATE aborts the tx, the fallback UPDATE then fails with `25P02`, and the route returns 500 for `release`, `cancel` and `fulfill`.

**Fix:** add the migration before using the column; remove the catch-fallback (it cannot recover a Postgres transaction).

### H4 - Transfer creation fails after swallowed `binId`/`toBinId` update
**Tree:** agent2
**File:** `app/api/stock-transfers/route.ts:82`

Evidence:
```ts
try { await conn.query('UPDATE stock_transfers SET binId = ?, toBinId = ? WHERE id = ? AND companyId = ?', ...); } catch {}
const [row] = await conn.query<RowDataPacket[]>('SELECT * FROM stock_transfers WHERE id = ?', [id]);
```
`stock_transfers` (`tenant.sql:1668-1691`) has no `binId`/`toBinId` columns. The caught error leaves the tx aborted, the next SELECT throws `25P02`, and every transfer creation returns 500. The same change later reads `existing.binId` in `[id]/route.ts` - always undefined.

**Fix:** add the columns in a migration (and to `tenant.sql`) or drop the update; never swallow errors inside a transaction.

### H5 - Project cost summary uses nonexistent column and table
**Tree:** agent2
**File:** `app/api/reports/project-cost-summary/route.ts:26`, `:55`

Evidence:
- Line 26: `SELECT p.id, p.name, p.code, p.status, p.budget FROM projects p` - `projects` (`tenant.sql:1143-1164`) has no `budget` column. This query is not wrapped in `catch`, so the report always returns 503.
- Line 55: `LEFT JOIN po_items poi ON poi.poId = po.id` - the table is `purchase_order_items` (`tenant.sql:1168`), and the columns are `orderedQty`/`rate`, not `quantity`. The error is caught (lines 60-62) and `committed` silently becomes `[]`, so committed cost is always 0.

**Fix:** use a real budget source (`cost_centres.budgetAmount`, or add `projects.budgetAmount`), join `purchase_order_items` with `orderedQty`, and do not silently zero a failed query.

### H6 - Supplier invoice POST queries columns that do not exist
**Tree:** agent1
**File:** `app/api/supplier-invoices/route.ts:82` (also `:156` companies.stateCode)

Evidence:
```ts
'SELECT id, name, gstin, state, stateCode FROM suppliers WHERE id = ? AND companyId = ?'
```
`suppliers` (`tenant.sql:1769-1786`) has `gstNo`, `panNo`, `state`, ... - no `gstin`, no `stateCode`. The query is not guarded, so every supplier-invoice creation with a `supplierId` fails with 503. Line 156 (`SELECT gstin, state, stateCode FROM companies`) is inside `try/catch`, so `stateCode` silently nulls the company GST context and GST split becomes UNKNOWN.

**Fix:** `SELECT id, name, gstNo, state FROM suppliers` (read `gstNo`), and `SELECT gstin, state FROM companies`.

### H7 - Labour bill INSERT column/value/parameter mismatch
**Tree:** agent1
**File:** `app/api/labour-bills/route.ts:103-108`

Evidence (AST audit): 29 columns, 30 value expressions, 29 `?` placeholders, 28 parameters.
```sql
INSERT INTO labour_bills (id, companyId, docNo, billDate, contractorId, contractorName,
  projectId, departmentId, workLocationId, costCentreId, workOrderId, periodFrom, periodTo,
  grossAmount, taxAmount, cgstAmount, sgstAmount, igstAmount, deductions, netPayable,
  status, dueDate, paymentTermsId, paymentTermSnapshot, taxProfileId, taxSnapshot, remarks,
  createdBy, createdByName)
VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'DRAFT',?,?,?,?,?,?,?,?)
```
The INSERT fails at parse time (`INSERT has more expressions than target columns`) and the parameter list is also one short.

**Fix:** align columns, values and the parameter array (likely the missing `totalAmount` column or one extra placeholder).

### H8 - Duplicate migration number and incompatible `labour_bills` schemas
**Trees:** main vs agent1
**Files:** [main] `database/tenant/0058_quotation_finance.sql`, `0059_supplier_invoice_finance.sql`, `0060_contractor_bill_finance.sql`, `0061_labour_bills.sql`; [agent1] `database/tenant/0058_supplier_invoice_finance_fields.sql`

Evidence:
- Two different migrations share number `0058` (different file names, so both would be applied - ordering becomes alphabetical and accidental).
- Both define `labour_bills` with `CREATE TABLE IF NOT EXISTS` but incompatible columns. Main `0061`: `billNo`, `supplyType`, `utgstAmount`, `totalAmount`, `payableId`, `approvedBy/At`, `workDescription`, items keyed by `billId`. Agent 1 `0058`: `workOrderId`, no `totalAmount`/`payableId`, items keyed by `labourBillId`. Whichever runs first wins; the other `CREATE TABLE` is a silent no-op and the corresponding code fails at runtime with "column does not exist".
- Both also create index `idx_supplier_invoices_project` with different definitions (`("projectId")` vs `("companyId","projectId")`); the second `CREATE INDEX IF NOT EXISTS` is skipped.

**Fix:** one owner for migrations (per coordination plan, Agent 1). Keep a single `labour_bills` schema, renumber Agent 1's file into its reserved range (e.g. `0062`), delete the duplicate definition, and reconcile the two `app/api/labour-bills` implementations.

### H9 - New tenant migrations are never applied to existing tenants; template is missing columns the runtime uses
**Tree:** main
**Files:** `scripts/apply-supabase-schema.mjs:116-129`, `database/postgres/tenant.sql`

Evidence:
- The `additive` migration list stops at `tenant/0037_notifications_schema.sql`. Migrations `0038`-`0067` (including all agent migrations) are never applied to existing `erp_tenant_*` schemas by the deploy script. `tenant.sql` is only the template for *new* tenants (stored as template version 23).
- `database/postgres/tenant.sql:1592-1608` defines `stock_ledger` without `binId`, while `services/stockService.ts:218-219` always inserts `binId`. `binId` is only added by `database/tenant/0042_warehouse_locations_bins.sql:60`, which is not in the additive list nor mirrored in `tenant.sql`.
- `0063`-`0067` are not mirrored into `tenant.sql` either (no `dmr_entries.departmentId`, no `stock_issues.binId`, no `material_returns.projectId`, no `stock_adjustments.projectId`), yet Agent 2 writes those columns.

**Fix:** make the additive list auto-discover `database/tenant/*.sql` in filename order (or add every file), mirror all migrations into `tenant.sql`, and add a schema-drift check comparing `lib/sql/catalog.json`/runtime columns against the template.

### H10 - Ambiguous GROUP BY in consumption register
**Tree:** main
**File:** `app/api/consumption/route.ts:20-36`, `:83`

Evidence: the query always joins `departments`, `work_locations`, `projects`, `cost_centres` (lines ~73-76), then `GROUP BY ${grouping.keys.join(', ')}`. The rewrite layer canonicalizes bare names via the catalog, so:
- `project` grouping: `GROUP BY "projectId"` - `projectId` exists on `stock_issues`, `departments`, `work_locations`, `cost_centres` and `projects` -> `column reference "projectId" is ambiguous`.
- `department` grouping: `"departmentId"` exists on `stock_issues`, `work_locations`, `cost_centres` -> ambiguous.
- `location` grouping: `"workLocationId"` exists on `stock_issues`, `cost_centres` -> ambiguous.

`groupBy=department|location|project` therefore returns 503; `contractor`/`costCentre` work.

**Fix:** qualify the group keys (`si.projectId`, `si.departmentId`, ...) or group by select-list aliases/positions.

### H11 - Double-quoted camelCase identifiers in contractor-bills SQL (pre-existing)
**Tree:** main (also agent1/agent2 baseline)
**File:** `app/api/contractor-bills/route.ts:15-21`

Evidence: `SELECT b.*, w."woNo" AS woNo ... LEFT JOIN work_orders w ON w.id = b."woId" ... WHERE b."companyId" = ?`.
`lib/sql/rewrite.ts:115-129` tokenizes double-quoted text as a string token, and lines 279-283 convert it to a single-quoted MySQL string. Runtime probe with the real rewrite function:
```
IN : SELECT b.*, w."woNo" AS woNo FROM contractor_bills b WHERE b."companyId" = ?
OUT: SELECT "b".*, "w".'woNo' AS "woNo" FROM "erp_tenant_x"."contractor_bills" "b" WHERE "b".'companyId' = $1
```
`w.'woNo'` is invalid Postgres syntax, so this GET route always returns 503.

**Fix:** remove the double quotes - the catalog already canonicalizes bare `woNo`, `woId`, `companyId` to the correct case.

### H12 - Integer stock columns vs fractional posting quantities
**Files:** `services/stockService.ts:34,181-206`; [main] `database/postgres/tenant.sql:118-131` (`bin_stock` integer), `:743-756` (`inventory` integer), `:1620` (`stock_movements.quantity` integer), `:1674` (`stock_transfers.quantity` integer)

Evidence: `StockEventInput.qtyDelta` is a `number` and `assertFiniteQuantity` only rejects non-finite/zero - fractions are accepted. Document quantities are `numeric(18,4)` (`grn_items` `tenant.sql:679-680`, `stock_ledger.qtyDelta` `:1598`) and units include KG/MTR. Writing e.g. `2.5` into `inventory."availableQuantity"` (integer) makes PostgreSQL raise `invalid input syntax for type integer` (22P02), so fractional receipts/issues fail with 503.

**Fix:** migrate all stock quantity columns to `numeric(18,4)` consistently, or explicitly enforce integer quantities at the API boundary and document the restriction.

### H13 - Swallowed payable insert can report approval success without persisting
**Tree:** agent1
**File:** `app/api/supplier-invoices/[id]/route.ts:109-137`

Evidence: the `INSERT INTO payables ...` is wrapped in `try/catch` inside `withTransaction`; the catch only logs. If the insert fails (missing column, constraint, etc.), the tx is aborted, the callback returns `{ status: 'APPROVED' }`, `COMMIT` silently rolls back (including the preceding `UPDATE supplier_invoices SET status = 'APPROVED'`), and the API responds success. The user believes the invoice is approved; the DB still says SUBMITTED.

**Fix:** remove the catch and let the approval fail atomically, or use a savepoint if the payable is genuinely optional.

### M1 - Weighted average cost silently degrades to product master price
**Tree:** agent2, `lib/inventoryClassification.ts:88-115`

The query uses `inventory.unitCost`, but `inventory` has no such column (`tenant.sql:743-756`). The error is caught (line 104) and the function falls back to `products.costPrice/unitCost/price`. So `getWeightedAvgCost` never computes a weighted average and cost snapshots/reports use the master price. **Fix:** compute from `stock_ledger` (`SUM(qtyDelta*unitCost)/SUM(qtyDelta)` over receipts) or maintain an `inventory.unitCost` through `postStockEvent`.

### M2 - Reservation fulfill is not coupled to the linked issue
**Tree:** agent2, `app/api/reservations/[id]/route.ts:60-101`

`fulfill` only checks that `issueId` exists; it does not verify the issue consumed the reservation quantity nor that the issue is posted. It then decrements RESERVED by the full remaining reservation and returns nothing to AVAILABLE. If the linked issue is smaller (or unrelated), the difference vanishes from `available + reserved + damaged + lost`. **Fix:** require `SUM(issue.quantity) >= reservation remaining` (or consume proportionally), persist the link, and return any unconsumed remainder to AVAILABLE.

### M3 - Float money math in document line amounts
**Trees:** main / agent1

Examples: [main] `app/api/supplier-invoices/route.ts:173-177` (`round2(quantity * lineRate)`, float subtotal accumulation), `app/api/quotations/route.ts` line amounts, [agent1] `app/api/labour-bills/route.ts:76-83` (`r2(qty * rate)`). `lib/finance.ts:194` documents `round2` as display-only, yet it rounds computed money. `lib/money.ts` (`mulMoney`, `sumMoney`) already exists for fixed-point math. **Fix:** compute `quantity*rate` and sums through `lib/money` helpers.

### M4 - Flat tax charged with zero GST components when place of supply is unknown
**Tree:** agent1, `app/api/supplier-invoices/route.ts:238-247`

When `supply.supplyType` is UNKNOWN, the code sets `lineTax = round2(amount * ratePercent / 100)` but leaves `cgstAmount/sgstAmount/igstAmount = 0`. The invoice total includes tax that no GST report can attribute, so `taxAmount <> cgst+sgst+igst`. **Fix:** either do not charge GST until place of supply is resolved, or record the amount as an explicit "undetermined" component and block approval.

### M5 - Duplicate invoice number race
**Tree:** main, `app/api/supplier-invoices/route.ts:140-148`; schema `tenant.sql:1713-1737`

The duplicate check is `SELECT ... LIMIT 1` followed by `INSERT`, with no unique index on `("companyId","invoiceNo")`. Two concurrent requests can both pass. Material double-billing is separately blocked by the GRN quantity match, but duplicate invoice numbers can still be stored. **Fix:** add `CREATE UNIQUE INDEX ... ON supplier_invoices ("companyId","invoiceNo") WHERE "invoiceNo" IS NOT NULL`.

### M6 - Missing audit logging on stock/finance mutations
Stock issue, material return, reservation, purchase return, stock adjustment, stock transfer, supplier invoice and labour bill routes write no audit entries (verified by searching each route folder for `audit`). GRN posting, contractor bills and payables do. **Fix:** write `audit_logs` rows inside the same transaction for create/update/post/reverse.

### M7 - Broken fallback query in department consumption
**Tree:** agent2, `app/api/reports/department-consumption/route.ts:62-64`

The fallback rewrites the WHERE clause with `where.replace(/ OR si\.projectId = \? OR mr\.projectId = \?/g, '')`, which leaves ` AND (l.projectId = ?` unclosed and still passes the project (and date) parameters. When `projectId` is set, the fallback fails too. **Fix:** build the fallback WHERE independently instead of string-patching.

### M8 - Postgres-incompatible "extended insert else legacy" fallback
**Tree:** agent1, `app/api/supplier-invoices/route.ts:295-335`

Both the header and item inserts are `try { extended } catch { legacy }`. In PostgreSQL the failed extended insert aborts the transaction, so the legacy insert always fails with `25P02`; the fallback is dead code and any missing column becomes a hard error anyway. **Fix:** check schema/columns up front (or always use the migrated schema), never catch database errors inside a transaction.

### LOW findings
- **L1** Agent 2's edited files start with a UTF-8 BOM (`\uFEFFimport ...`, visible in every diff). Write UTF-8 without BOM to avoid tooling surprises.
- **L2** [agent1] `app/api/reports/gst-summary/route.ts:29` default status includes `DRAFT`/`SUBMITTED`, but the note at line 64 says drafts appear only when explicitly filtered.
- **L3** [agent1] `app/api/labour-bills/route.ts:18,44` requires page `contractors`, while the route rule ([agent1] `lib/routePermissions.ts:52`) maps `/api/labour-bills` to page `po` - users with `po` but not `contractors` get 403.
- **L4** Post-lock updates by id without `companyId` (e.g. [main] `app/api/grn/[id]/route.ts:116-118`). Not exploitable while each company has its own schema, but defense-in-depth suggests keeping the tenant predicate.
- **L5** [agent1] `lib/money.ts:24-38`: `toMinorUnits(value, decimals)` uses the 2dp scale for any `decimals` other than 2 or 4 instead of throwing.
- **L6** [agent2] `app/api/material-returns/route.ts:9`: unused import `pickInventoryClassification`.

## Suspected / needs verification
- **Live database state (S1).** I could not query the database (read-only mission; the configured DB is treated as production). Whether `database/tenant/0042` (`stock_ledger.binId`) and `0063`-`0067` were applied manually to the live schemas decides whether H1/H2/H3/H4/H9 fail at runtime. If they were applied by hand, the template/apply-script gap remains a deployment risk for the next tenant.
- **Silent-rollback mechanics (S2).** The conclusion that `COMMIT` on an aborted transaction silently rolls back follows from documented PostgreSQL behavior and `lib/sql/index.ts:61`; no local Postgres was available to execute a live reproduction.
- **Agent 1 extended-insert column set (S3).** Re-verify against the final migration once `0058_supplier_invoice_finance_fields.sql` is merged/renumbered.
- **Which labour-bills implementation wins (S4).** The coordinator must choose between the main-tree implementation (`billId`, `totalAmount`, `payableId`) and Agent 1's worktree implementation (`labourBillId`, `workOrderId`).

## Clean areas verified
- **GST split engine** (`lib/gst.ts:121-174`): exactly one of CGST+SGST/UTGST or IGST; intra-state halves are exact (`sgst = totalTax - cgst`); NIL/EXEMPT/NON_GST produce no components; unknown place of supply produces no components rather than a guess. UTGST replaces SGST for union territories.
- **Finance helpers** (`lib/finance.ts`): tax profile and payment terms are resolved company-scoped, effective-dated, and snapshotted on the document (history preserved); `gstTotals` sums components in fixed point.
- **Classification validation** (`lib/classification.ts:37-89`): ids checked against the caller's company; project/department/work-location/cost-centre consistency cross-checked; inheritance never overwrites explicit child values.
- **Tenant authorization** (`lib/tenantHandler.ts`): deny-by-default route map, RBAC per action, module/subscription gating, seat/warehouse/project plan limits, storage/OCR quotas, rejection of client-supplied `companyId`/`tenantId`/`database`, rate limiting.
- **CSRF/origin** (`lib/session.ts:27-57`): Origin check on writes plus HMAC `x-erp-csrf` token for non-GET requests.
- **Private document access** (`app/api/files/[...path]/route.ts`): path-segment validation, company-scoped storage keys, DB ownership check per document type, `private, no-store` responses.
- **Stock posting engine logic** (`services/stockService.ts`): idempotency key + payload hash (duplicate returns without posting; reused key with different payload rejected), `FOR UPDATE` row locks, negative-bucket rejection, `totalQuantity = sum(buckets)` maintained, bin mirroring, ledger append. `ON CONFLICT` targets match real unique constraints (`inventory(productId,warehouseId)`, `bin_stock(binId,productId)`, `idempotency_keys(scopeKey)`).
- **GRN posting** (`app/api/grn/[id]/route.ts`): status row lock prevents double posting; PO lines locked in deterministic order; over-receipt rejected; stock, PO counters, GRN status and audit in one transaction.
- **Supplier invoice approval** (`app/api/supplier-invoices/[id]/route.ts` baseline and `lib/supplierInvoiceMatch.ts`): self-approval blocked; GRN locked during approval; 3-way match blocks over-billing beyond remaining billable qty; payable created exactly once (guarded by unique index `uq_payables_company_source`); payment goes through the payable ledger.
- **Migrations authored by agents (main 0058-0067)**: additive only (`ADD COLUMN IF NOT EXISTS`, `CREATE TABLE/INDEX IF NOT EXISTS`), no `DROP`/`TRUNCATE`/`DELETE`; backfills use `COALESCE`/`IS NULL` and do not overwrite existing values. Verified across all three trees.
- **SQL injection sweep**: every `${...}` interpolation into SQL is a whitelisted fragment (fixed column map, `conditions.join(' AND ')`, placeholder joins, whitelisted sort keys); no request input is interpolated raw.
- **INSERT placeholder/value audit** (AST-based over all `.ts`/`.sql` in all three trees): 0 mismatches in main and agent2; the single agent1 mismatch is H7.
- **Secrets**: no hardcoded API keys, passwords or tokens found in `app/`, `lib/`, `services/`, `scripts/`.

## Method
- `git diff`/`git status` per tree against baseline `369c4fd`.
- PowerShell/grep sweeps for double-quoted camelCase identifiers in SQL, `${}` SQL interpolation, destructive DDL, float money (`toFixed`/`parseFloat`/`Math.round(*100)`), hardcoded secrets, and audit logging.
- Custom AST probes (TypeScript compiler API, run with `tsx` from the repo's `node_modules`): INSERT column/value counting with a depth-aware value parser, placeholder/param counting, and id-only query detection.
- A runtime probe of `lib/sql/rewrite.ts` to prove how double-quoted identifiers are rewritten.
- Every schema target was checked against `database/postgres/tenant.sql` and the `database/tenant/*.sql` migrations.
