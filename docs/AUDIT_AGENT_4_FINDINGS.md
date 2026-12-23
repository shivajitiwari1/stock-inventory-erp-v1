# Audit Agent 4 - Functional Completeness & Test Evidence Findings

- Audit date: 2026-12-23, snapshot ~21:40 local time
- Baseline: `369c4fd` ("checkpoint: baseline before parallel agent work")
- Reviewer: Audit Agent 4 (read-only)
- Method: `git status` / `git diff 369c4fd` per tree, source review, `npx tsc --noEmit` in both worktrees, schema cross-checks against `database/postgres/tenant.sql`.
- **Volatility note:** both worktrees were being edited live during this audit (files changed between reads). Findings are a point-in-time snapshot; compiler results quoted below are the ones observed at ~21:40. Earlier transient failures (e.g. Agent 2 `lib/inventoryClassification.ts` TS7053, Agent 1 213 parse errors in `supplier-invoices/route.ts`) were fixed by the snapshot time and are not counted as open blockers, except where the underlying defect remains.

## Worktree delivery state

| Tree | Branch | Commits since 369c4fd | Working-tree entries | `npx tsc --noEmit` at snapshot |
|------|--------|----------------------|----------------------|-------------------------------|
| `stock-erp-agent1` | `agent1/procurement-finance` | **0** | 13 (9 modified, 4 untracked) | PASS at final check (failed at 21:40 with 14 x TS2737 in `lib/money.ts`; fixed during the audit) |
| `stock-erp-agent2` | `agent2/inventory-ops` | **0** | 16 (11 modified, 5 untracked) | PASS (exit 0) |
| `stock-inventory-erp-v1` (main) | `checkpoint-phase10` | 0 | 47 | not run (SQL/docs/edits only at snapshot) |

No agent work is committed. Nothing can be reviewed or merged as a unit yet. All evidence below is against uncommitted working-tree state.

## Summary

| Severity | Agent 1 | Agent 2 | Cross-cutting | Total |
|----------|---------|---------|---------------|-------|
| BLOCKER  | 2 | 4 | 2 | 8 |
| MAJOR    | 4 | 4 | 3 | 11 |
| MINOR    | 3 | 4 | 0 | 7 |

(One Agent 1 blocker, A1-1, was resolved during the audit and is kept below for traceability.)

---

## Cross-cutting findings

### X-1 - BLOCKER - Migration numbering collides across trees, and two incompatible `labour_bills` schemas exist

Coordination plan (`docs/PARALLEL_AGENT_COORDINATION_PLAN.md`) reserves 0058-0069 for Agent 1 and **0070-0079 for Agent 2**. Actual state:

- Main tree has untracked migrations `0058_quotation_finance.sql` ... `0067_report_indexes.sql` (no 0062). Files 0063-0067 are Agent 2 domain (DMR/issues/returns/transfers/indexes) and sit **inside Agent 1's reserved range**, not 0070-0079.
- Agent 1 worktree has its own `0058_supplier_invoice_finance_fields.sql` - a **different 0058 file** that overlaps columns added by main-tree `0058_quotation_finance.sql` and `0059_supplier_invoice_finance.sql`.
- `labour_bills` is defined twice, incompatibly:
  - main `database/tenant/0061_labour_bills.sql`: has `billNo`, `workDescription`, `supplyType`, `utgstAmount`, `totalAmount`, `payableId`, `approvedBy/At`; items use `billId`.
  - agent1 `database/tenant/0058_supplier_invoice_finance_fields.sql`: has `workOrderId`, `remarks`, no `totalAmount`/`payableId`/`approvedBy`; items use `labourBillId`, `workerName`.
  Both use `CREATE TABLE IF NOT EXISTS`, so the second one silently no-ops and any code written against the other shape breaks at runtime.
- `docs/AGENT_1_PROCUREMENT_FINANCE_PROGRESS.md` says Agent 1 owns only 0058-0062 ("max 5"), contradicting the coordination plan's 0058-0069.
- Neither `scripts/local-migrate.mjs` (reads `database/migrations` only) nor the hard-coded additive list in `scripts/apply-supabase-schema.mjs` (ends at `tenant/0037`) will apply any of 0058-0067 to existing tenants.

**Completion step:** agree one numbering map, delete/rename the duplicate 0058, keep a single `labour_bills` shape, add the new files to the deployment path, and mirror every file into `database/postgres/tenant.sql`.

### X-2 - MAJOR - Work is split across main tree and worktrees, with uncommitted concurrent edits

At snapshot the main tree had 47 uncommitted entries spanning **both** agents' ownership areas (`app/api/dmr/*`, `app/api/material-returns`, `app/api/quality-inspections`, `app/api/stock-issues` from Agent 2 areas; `app/api/po`, `app/api/quotations`, `app/api/contractor-bills`, `app/api/supplier-invoices` from Agent 1 areas), while the worktrees also hold edits to the same files. Agent 1's progress doc even says "two agents, same tree". This defeats the worktree isolation model and risks lost updates / duplicated effort.

**Completion step:** each agent finishes in its own worktree only; the main tree is reserved for the coordinator's merge.

### X-3 - MAJOR - Zero test evidence from either agent

No test file was added in either worktree (`git status` contains no `test`/`spec` entries), and neither progress doc records a runnable test or a recorded result. `docs/AGENT_2_INVENTORY_PROJECT_PROGRESS.md` nevertheless lists 17 "Completed Tasks". The required gates in the coordination plan (`npx tsc --noEmit`, `npm run build`, lint) have no recorded output anywhere.

**Completion step:** add at least one runnable test per implemented module (or record exact commands + output in the progress doc), and never mark a module completed without a recorded result.

---

## Agent 1 (Procurement / Finance / Billing) - worktree `stock-erp-agent1`

### A1-1 - RESOLVED during audit - `lib/money.ts` did not compile (TS gate failed)

- File: `lib/money.ts`
- Evidence at 21:40: `npx tsc --noEmit` -> 14 errors, all TS2737 "BigInt literals are not available when targeting lower than ES2020" (lines 12, 13, 41, 74, 75, 83, 85, 96, 108). `tsconfig.json` target is `ES2017`.
- Resolution: the agent replaced the literals with `BigInt(100)` / `BigInt(10000)`; `npx tsc --noEmit` now passes at the final check. Kept for traceability only.

### A1-2 - BLOCKER - `roundMoney` rejects values with >2 decimals but is used as a rounding function

- Files: `lib/money.ts` (`roundMoney` -> `toMinorUnits`, which throws "Amount has more than 2 decimal places"), `app/api/supplier-invoices/route.ts:13` (`const round2 = (n) => Number(roundMoney(n))`), `app/api/labour-bills/route.ts:13` (same `r2`).
- Evidence: `toMinorUnits('15.4995', 2)` throws because the discarded fraction `95` is non-zero. `round2(quantity * rate)` and `round2(amount * ratePercent / 100)` routinely produce >2dp values (e.g. qty 1.5 x rate 10.333), so invoice/labour creation returns a 500 instead of rounding.
- **Completion step:** implement half-up rounding in `roundMoney` (like `mulMoney`/`percent` already do) and add a unit test for `round2(1.5*10.333)`.

### A1-3 - BLOCKER - Most assigned modules have no implementation in the branch

- Requirement areas with no branch code at snapshot (only schema in the main tree): supplier quotations API classification/tax/payment terms, contractor bills classification, labour-cost report, supplier/contractor payables report. `docs/AGENT_1_PROCUREMENT_FINANCE_PROGRESS.md` marks all 8 modules "IN PROGRESS" with an empty migrations table and empty test evidence.
- What exists in the branch: `app/api/po/route.ts` (quotation -> draft PO), `app/quotation-comparison/page.tsx` (button), `app/api/supplier-invoices/*` (GST split/snapshot, over-billing guard, AP link), `app/api/labour-bills/route.ts`, `app/api/reports/gst-summary/route.ts`, `app/labour-billing/page.tsx`, `lib/money.ts`, one migration, menu/route-permission entries.
- **Completion step:** implement each module end-to-end (API + page + validation) or explicitly move it out of scope in the progress doc.

### A1-4 - MAJOR - `round2` is used but `taxAmount` fallback for unknown place of supply is not persisted per component

- File: `app/api/supplier-invoices/route.ts` (line ~242-246)
- Evidence: when supply type is UNKNOWN the code computes `lineTax` but leaves `cgstAmount/sgstAmount/igstAmount` at 0, so the invoice header's `taxAmount` will not equal `cgst+sgst+igst`; GST summary will under-report components.
- **Completion step:** either set a component (e.g. IGST as fallback) or store the unresolved tax in a dedicated column and exclude it from component sums; document the rule.

### A1-5 - MAJOR - AP auto-create is best-effort and silently swallowed

- File: `app/api/supplier-invoices/[id]/route.ts` (~lines 109-138)
- Evidence: the whole payable insert is wrapped in `try/catch { console.error }`. If it fails, the invoice is still APPROVED with no payable, and the later mark-paid sync finds nothing - payment tracking silently diverges.
- **Completion step:** make AP creation part of the approval transaction (fail the approval if it cannot be created) or record a visible pending-AP status.

### A1-6 - MAJOR - Labour billing UI is thin

- File: `app/labour-billing/page.tsx`
- Evidence: only `billDate` is marked required; contractor is free text (no dependent dropdown); project / department / work location / cost centre / payment terms fields are absent even though the API accepts them; no search or pagination (fixed `pageSize=100`); amounts rendered with `toFixed(2)` (no ₹ / en-IN grouping); dark-theme classes are partial (inputs have no `dark:` border/text); no edit/approve/delete actions.
- **Completion step:** add master dropdowns, the classification fields, search + pagination, currency formatting via `formatMoney`, and the missing dark classes.

### A1-7 - MINOR - Quotation comparison table header/body column mismatch

- File: `app/quotation-comparison/page.tsx`
- Evidence: a new action `<td>` ("Create Draft PO") was added per row (line ~177) but the header still has 7 `<th>` (line 162), so the last column has no header.

### A1-8 - MINOR - Unrelated, malformed edit to the reminder message

- File: `app/api/payables/reminders/run/route.ts:58`
- Evidence: the rupee symbol and separator were removed (`Rs. ... due ...`) and the line is mis-indented; unrelated to the assigned modules and untested.
- **Completion step:** revert or justify, and keep formatting consistent.

### A1-9 - MINOR - BOM bytes prepended to edited files

- Files: `app/api/supplier-invoices/route.ts`, `app/api/supplier-invoices/[id]/route.ts`, `lib/menu.ts`, `lib/routePermissions.ts`, etc. (`import` shows as `﻿import`).
- Impact: cosmetic today, but can break scripts/diffs and is a symptom of the editing toolchain. **Completion step:** strip the BOM.

### Agent 1 requirement matrix

| Requirement | Status | Evidence |
|---|---|---|
| Supplier quotations + PO integration (classification, tax slab, payment terms) | PARTIAL | Branch: `app/api/po/route.ts` quotation -> draft PO, `app/quotation-comparison/page.tsx` button. Quotation API/page changes only exist uncommitted in the main tree. No tests. |
| GRN/MRN -> supplier invoice + three-way matching | PARTIAL | `app/api/supplier-invoices/route.ts` over-billing guard vs GRN accepted - returned - invoiced; `[id]` approval AP link. Match engine pre-existed. No test. |
| Classification inheritance (quotation, supplier invoice, contractor bill) | PARTIAL | Supplier invoice inherits GRN then PO (`departmentId`/`workLocationId`/`costCentreId`). Contractor bills and quotation code not in branch. |
| GST slab selection + snapshots | PARTIAL | `app/api/supplier-invoices/route.ts` uses `lib/gst.ts` split + snapshot per line; `app/api/reports/gst-summary/route.ts`. No quotation/contractor implementation, no test. |
| Payment terms / due date / payable tracking | PARTIAL | `labour-bills` snapshot + dueDate; supplier invoice payable link; no payment-terms UI, no test. |
| Contractor bills classification; labour billing | PARTIAL | `app/api/labour-bills/route.ts` + `app/labour-billing/page.tsx` exist; contractor bills code only in main tree; no approve/post workflow for labour bills. |
| Reports: GST summary, labour cost, supplier/contractor payables | PARTIAL | Only `app/api/reports/gst-summary/route.ts`; labour-cost and payables reports missing in branch; no UI. |
| Shared docs | PARTIAL | `docs/AGENT_1_PROCUREMENT_FINANCE_PROGRESS.md` honest ("IN PROGRESS") but has empty migrations and test-evidence tables. |

---

## Agent 2 (Inventory / Project Operations) - worktree `stock-erp-agent2`

### A2-1 - BLOCKER - `project-cost-summary` endpoint always fails: `projects.budget` does not exist

- File: `app/api/reports/project-cost-summary/route.ts:26` (`SELECT p.id, p.name, p.code, p.status, p.budget FROM projects p ...`) and `:73`.
- Evidence: `database/postgres/tenant.sql` `projects` table (lines 1143-1163) has no `budget` column, and no migration in either tree adds one (grep of `database/` for projects budget: none; only `cost_centres.budgetAmount` exists, `0045_cost_centre_master.sql`).
- Impact: the endpoint throws and returns 500 on every call.
- **Completion step:** remove `p.budget` (variance null) or read the budget from `cost_centres.budgetAmount` aggregated per project; add a migration only if a project budget is actually introduced.

### A2-2 - BLOCKER - `getWeightedAvgCost` can never return a cost in this schema, so all cost reports are zero

- File: `lib/inventoryClassification.ts:87-114`
- Evidence: first query reads `inventory.unitCost` - the `inventory` table has no such column (`tenant.sql:743-756`; `unitCost` at line 1599 belongs to `stock_ledger`). Fallback reads `products.costPrice, unitCost` - `products` only has `price` (`tenant.sql:1116-1138`). Both queries throw, both are swallowed, function returns `null`.
- Impact: `stock_ledger.unitCost` snapshots from issues/returns/transfers are always null; `department-consumption`, `location-consumption`, `cost-centre-budget-vs-actual` and `project-cost-summary` compute actual cost as `SUM(qty * COALESCE(unitCost,0)) = 0`. The claimed "actual consumption cost" requirement is not met.
- **Completion step:** derive weighted average from `stock_ledger` (`SUM(qtyDelta*unitCost)/SUM(qtyDelta)`) or add an inventory cost column via a migration; never swallow the SQL error silently.

### A2-3 - BLOCKER - Progress doc claims completed modules that have no code in the branch and no tests

- File: `docs/AGENT_2_INVENTORY_PROJECT_PROGRESS.md` (in main tree), "Completed Tasks" lines 6-23.
- Evidence: at snapshot the branch has changes to `dmr/entries`, `material-returns`, `purchase-returns`, `reservations`, `stock-adjustments`, `stock-issues`, `stock-transfers` only. There is **no change** to `app/api/consumption/route.ts`, `app/api/quality-inspections/route.ts`, and no UI page for any of the four new reports. The generic reports API (`app/api/reports/route.ts`) still supports only stock/low-stock/valuation/movement. No test files exist. Earlier in the session the doc's "Project Cost Summary" claim was backed by an endpoint that always 500s (A2-1).
- **Completion step:** reword the doc to per-module status with evidence links, and only mark a module completed after a recorded run.

### A2-4 - MAJOR - Classification writes are silently discarded when the columns are missing (and they are missing in the branch)

- Files: `lib/inventoryClassification.ts:116-133` (`catch { /* Older schemas may not have these columns yet */ }`), used by `app/api/stock-issues/route.ts`, `app/api/reservations/route.ts`, `app/api/material-returns/route.ts`, `app/api/purchase-returns/route.ts`, `app/api/stock-adjustments/route.ts`, `app/api/dmr/entries/route.ts`, `app/api/dmr/entries/[id]/route.ts`.
- Evidence: the branch's highest migration is `0057_grn_classification.sql` - no migration adds `stock_issues.departmentId/workLocationId/costCentreId/binId`, `stock_reservations.*`, `material_returns.*`, `purchase_returns.*`, `stock_adjustments.*` or `dmr_entries.*`. The columns exist only in untracked main-tree `0063-0067`. The catch hides the failure, so the API returns 201 while nothing is stored.
- **Completion step:** get the migrations into the branch (via Agent 1 coordination), and remove the swallow - log/raise when the column is absent.

### A2-5 - MAJOR - Reservation `fulfill` does not verify the issue actually consumed the reservation

- File: `app/api/reservations/[id]/route.ts` (`action === 'fulfill'`)
- Evidence: it only checks that `issueId` exists in `stock_issues`; it never checks that the issue was created from this reservation, nor that issued quantities match reserved quantities. Any active reservation can be marked FULFILLED against any issue, decrementing RESERVED without a matching consumption.
- **Completion step:** require `stock_issues.reservationId = id` (or a reservation-item link) and compare quantities before releasing RESERVED; record the link in a column that exists.

### A2-6 - MAJOR - Transfer bin support cannot persist in the branch

- Files: `app/api/stock-transfers/route.ts` (`try { UPDATE stock_transfers SET binId = ?, toBinId = ? ... } catch {}`), `lib/transferPosting.ts`, `app/api/stock-transfers/[id]/route.ts`.
- Evidence: no `binId`/`toBinId` columns on `stock_transfers` in any migration in the branch or `tenant.sql` (grep: no match). The update is swallowed, so posting always sends `binId: null`.
- **Completion step:** add the columns via migration and remove the empty catch.

### A2-7 - MAJOR - Reports have no UI and rely on classification columns that are not present in the branch

- Files: `app/api/reports/{department-consumption,location-consumption,cost-centre-budget-vs-actual,project-cost-summary}/route.ts`
- Evidence: all return JSON only; no page consumes them. Their SQL joins `stock_issues.departmentId` etc., which do not exist in the branch, so each falls into the `catch` fallback and reports everything as "UNCLASSIFIED (classification columns pending migration)" with zero cost (A2-2).
- **Completion step:** migrations first, then a report page with filters, and a test against seeded data.

### A2-8 - MINOR - Encoding corruption and BOM in edited files

- Files: `app/api/material-returns/route.ts` (comment `Usable �+' AVAILABLE`), plus `﻿import` BOM in all 11 modified files.
- **Completion step:** fix the comment and strip BOMs.

### A2-9 - MINOR - `resolveEffectiveProjectId` is called inside line loops and its result discarded

- Files: reservation/material-return/purchase-return/adjustment routes.
- Evidence: `await resolveEffectiveProjectId(...)` per line with no assignment - duplicate validation queries per line, no effect.
- **Completion step:** validate once per warehouse, not per line.

### A2-10 - MINOR - `stock-issues` calls `getWeightedAvgCost` twice per request

- File: `app/api/stock-issues/route.ts` (once for the classification update, once for `postStockEvent`).
- **Completion step:** compute once and reuse.

### A2-11 - MINOR - Error messages lose interpolated values in `stock-issues`

- File: `app/api/stock-issues/route.ts` - e.g. `new Error('Unknown project')` after the refactor removed the project id from the message; minor debuggability loss.

### Agent 2 requirement matrix

| Requirement | Status | Evidence |
|---|---|---|
| DMR server-side classification | PARTIAL | `app/api/dmr/entries/route.ts`, `[id]` validate + attempt update; no migration in branch, errors swallowed (A2-4). |
| Issues | PARTIAL | `app/api/stock-issues/route.ts` classification/RBAC/bin/project resolution; cost snapshot always null (A2-2). |
| Consumption | MISSING | No change to `app/api/consumption/route.ts` in the branch (main tree only). |
| Reservations | PARTIAL | `app/api/reservations/route.ts` + `[id]` fulfill; fulfill linkage unverified (A2-5). |
| Transfers | PARTIAL | `lib/transferPosting.ts`, `stock-transfers/[id]`, `route` bin threading; columns absent (A2-6). |
| Returns | PARTIAL | `material-returns`, `purchase-returns` classification + bin + cost; no test. |
| Quality inspections | MISSING | No change in branch. |
| Adjustments | PARTIAL | `stock-adjustments/route.ts` classification/bin/cost; columns absent, cost null. |
| Department / location consumption | PARTIAL | API-only, no UI, falls back to UNCLASSIFIED with zero cost (A2-7). |
| Cost-centre budget vs actual | PARTIAL | API-only; budget from `cost_centres.budgetAmount`, actual zero (A2-2). |
| Project cost summary | PARTIAL (broken) | `p.budget` -> 500 (A2-1). |
| Progress doc / test evidence | MISSING | Claims 17 completed tasks, zero tests (A2-3). |

---

## UI/UX checklist

Only one new UI screen exists in the branches: `app/labour-billing/page.tsx` (Agent 1). All other new modules are API-only.

| Check | Labour billing page | Other new modules |
|---|---|---|
| Permanent labels | Yes | n/a (no page) |
| Required markers | Only Bill Date | n/a |
| Dependent dropdowns | No - contractor is free text | n/a |
| Loading / empty states | Yes ("Loading...", "No labour bills yet.") | n/a |
| Search / pagination | No (fixed `pageSize=100`) | n/a |
| Dark + light theme classes | Partial (inputs lack `dark:` variants) | n/a |
| Responsive layout | Basic (`grid-cols-1 md:grid-cols-4`, `overflow-x-auto`) | n/a |
| Readable currency formatting | No (`toFixed(2)` only) | n/a |

Existing screen touched: `app/quotation-comparison/page.tsx` - header/body column mismatch (A1-7).

## Test evidence audit

| Claim | Source | Verdict |
|---|---|---|
| 17 "Completed Tasks" for Agent 2 | `docs/AGENT_2_INVENTORY_PROJECT_PROGRESS.md` | **Not supported** - several have no branch code, none have a runnable test or recorded result (A2-3) |
| Agent 1 modules "IN PROGRESS" | `docs/AGENT_1_PROCUREMENT_FINANCE_PROGRESS.md` | Honest status, but the "Test evidence" section is empty and no test exists |
| `npx tsc --noEmit` gate | coordination plan | Both worktrees **PASS** at final check (Agent 1 failed mid-audit, see A1-1) |
| `npm run build` / lint | coordination plan | Not executed by either agent (no recorded output) |

## Suspected / needs verification

- `app/api/supplier-invoices/[id]/route.ts` AP insert: column/value counts match today (30/30) and all columns exist in `payables`, but it bypasses the standard AP service and may double-count in payable reports because `billAmount = subtotal` while `approvedAmount = netPayable = gross incl. tax`. Verify report math before merging.
- Agent 1's `gst-summary` uses `COUNT(*)::int` (Postgres syntax) while the local migration/test tooling is MySQL-based (`scripts/local-migrate.mjs`). Verify the dialect under the real runtime.
- Agent 2's reservation `fulfill` writes `fulfilledByIssueId` inside a `try/catch`; if the column is absent the status still changes to FULFILLED without any link. Verify the column exists before relying on it.
- Main-tree `0060_contractor_bill_finance.sql` backfills `work_orders.taxProfileId/paymentTermsId`; the `work_orders` columns could not be confirmed in `tenant.sql` by this audit. Verify before applying.

## Recommended order to unblock merge

1. Agent 1: implement half-up rounding in `roundMoney` (A1-2) and add a unit test.
2. Agent 2: fix `project-cost-summary` (A2-1) and the cost-source query (A2-2).
3. Both: settle migration numbering and remove duplicate `labour_bills` (X-1); land classification columns in the Agent 2 branch (A2-4).
4. Both: add runnable tests and record results; rewrite progress docs from evidence (A2-3, X-3).
5. Commit the work on each branch before the next audit pass.
