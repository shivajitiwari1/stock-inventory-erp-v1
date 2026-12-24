# Audit Agent 4 - Final Independent Audit (merged tree)

- Date: 2026-12-23
- Reviewer: Audit Agent 4 (read-only; only this file was written)
- Repository: `stock-inventory-erp-v1`, branch `main`, HEAD **`7124cdb`** ("agent2: fix inventory/project audit findings", committed 22:38:16 during this audit; the audit started on `0886ad8`)
- Previous audit: `docs/AUDIT_AGENT_4_FINDINGS.md` (baseline `369c4fd`)
- Snapshot: **2026-12-23 22:41 local time**.

## Snapshot and volatility (read this first)

The repository was **being edited and committed while this audit ran**. Between ~22:07 and ~22:41 another process modified 20+ files and created commit `7124cdb` at 22:38:16. `git status` went from 27 to 45 to 32 entries during the session, and ~30 files remain uncommitted on top of `7124cdb`. Latest source mtimes at the snapshot: `app/api/labour-bills/route.ts` 22:35:30, `app/api/supplier-invoices/route.ts` 22:35:12, `docs/AGENT_2_HANDOFF.md` 22:36:59; `database/postgres/tenant.sql` was last written at 22:17:59. This report file itself was deleted once by the concurrent cleanup and rewritten.

All findings below were re-verified against the tree as of the 22:41 snapshot (HEAD `7124cdb` + working tree). Anything edited after that time is out of scope for this report.

**Post-snapshot addendum (22:44):** commit `3e3e63b` ("agent2: strip UTF-8 BOM from edited inventory files") landed after the snapshot and removed the BOMs from `app/api/material-returns/route.ts`, `app/api/purchase-returns/route.ts`, `app/api/stock-issues/route.ts` and `lib/inventoryClassification.ts`; the BOM part of A1-9/A2-8 is therefore resolved after the snapshot. The U+FFFD corruption in `app/api/material-returns/route.ts:20` remains. No other finding was affected.

Gates independently run on this snapshot:

| Gate | Command | Result |
|---|---|---|
| Types | `npx tsc --noEmit` | **PASS** (exit 0, re-run at 22:41 on `7124cdb` + working tree) |
| Production build | `npx next build --webpack` | **PASS** (exit 0, compiled in 41s, 215 pages generated; run at ~22:35 just before `7124cdb` was committed) |
| Lint (changed/new key files) | `npx eslint app/api/labour-bills/route.ts "app/api/labour-bills/[id]/route.ts" lib/money.ts lib/inventoryClassification.ts app/api/reports/department-consumption/route.ts app/api/reports/project-cost-summary/route.ts components/CostReportPage.tsx` | **PASS** (no output) |
| Money contract (ad-hoc, runnable) | `tsx` script against `lib/money.ts` (8 cases) | **PASS** - `roundMoney('15.4995')='15.50'`, `roundMoney(1.5*10.333)='15.50'`, `roundMoney(-2.345)='-2.35'`, `toMinorUnits('15.4995')` throws, `mulMoney('10.333','1.5')='15.50'`, `percent('100','18')='18.00'`, `addMoney('0.1','0.2')='0.30'`, `formatMoney('1234567.5')='INR 12,34,567.50'` |
| SQL rewriter (ad-hoc, runnable) | `tsx` script calling `rewrite()` from `lib/sql/rewrite.ts` | **Reproduced a blocker** - double-quoted identifiers become string literals (N-16) |
| DB integration / migrations | not run | No isolated database; read-only audit; `.env` points at Supabase production. |
| Playwright E2E | not run | Requires running app + DB. |

## Summary of the previous audit's 23 findings

| Status | Count | IDs |
|---|---|---|
| FIXED | 11 | A1-1, A1-2, A1-3, A1-4, A1-5, A1-6, A2-1, A2-2, A2-4, A2-5, A2-10 |
| PARTIAL | 5 | X-1, X-2, A1-8, A2-6, A2-7 |
| STILL PRESENT | 7 | X-3, A1-7, A1-9, A2-3, A2-8, A2-9, A2-11 |

**Two new BLOCKERs** were found in the merged tree: N-1 (`tenant.sql` cannot provision a fresh tenant) and N-16 (contractor-bill list endpoint always fails).

---

## 1. Re-check of every previous BLOCKER / MAJOR

### Cross-cutting

**X-1 - BLOCKER (previous) - migration numbering collision and duplicate `labour_bills`**
Status: **PARTIAL (core collision fixed; deployment/template path still broken)**

- Numbering is now unique: `0058_quotation_finance.sql`, `0059_supplier_invoice_finance.sql`, `0060_contractor_bill_finance.sql`, `0061_labour_bills.sql`, `0063`-`0067`, `0070`. The old `0058_supplier_invoice_finance_fields.sql` is deleted in the working tree and its supplier-invoice body merged into `0059` (header comment `database/tenant/0059_supplier_invoice_finance.sql:1-7`).
- `labour_bills` has one canonical definition: `database/tenant/0061_labour_bills.sql:1-87` (items keyed by `labourBillId` at line 62). No other migration defines it (duplicate `CREATE TABLE` scan across `database/tenant/*.sql`: none).
- Still broken: `database/postgres/tenant.sql` contains `ALTER TABLE "contractor_bills"` (line 2201...) and `ALTER TABLE "labour_bills"` (line 2220-2228) but **no `CREATE TABLE` for either table anywhere in the file** - see **N-1 BLOCKER**.
- Still broken: `scripts/apply-supabase-schema.mjs:116-129` still hard-codes an additive migration list ending at `tenant/0037`, so 0038-0070 are never applied to existing tenants by the deployment script. `scripts/local-migrate.mjs:20` still targets the MySQL `database/migrations` folder, not `database/tenant`.

**X-2 - MAJOR - work split across trees / uncommitted concurrent edits**
Status: **PARTIAL**

- The two branches are merged (`0886ad8`), and further work was committed as `7124cdb` during this audit, so the split-tree problem is resolved for committed work.
- However ~30 files were still uncommitted at the snapshot and the tree was being edited live (see "Snapshot and volatility"). The deliverable does not yet contain all of the reviewed state.

**X-3 - MAJOR - zero test evidence from either agent**
Status: **STILL PRESENT**

- No test file was added by either agent: `git diff --name-only 369c4fd..HEAD -- tests e2e` returns nothing, and no new `*.test.*`/`*.spec.*` exists for money, GST, over-billing, classification, reservation fulfillment or the reports.
- Existing suites (`e2e/*.spec.ts`, `tests/unit/*`) are pre-existing and none covers the new modules (grep for `labour`, `roundMoney`, `gstSplit`, `fulfill` in `e2e/` and `tests/`: no matches).
- Agent 2's runtime probe (`tmp/agent2/probe.mjs`) is gitignored, requires a production Supabase access token and has no recorded PASS/FAIL output (see section 2).
- The gates recorded in the progress docs now hold for `tsc`/build/eslint on this snapshot (verified independently), but there is still no runnable automated test for any business rule.

### Agent 1

**A1-1 - (resolved during previous audit) - `lib/money.ts` did not compile**
Status: **FIXED** - `npx tsc --noEmit` passes (exit 0). Literals are now `BigInt(100)`/`BigInt(10000)` (`lib/money.ts:12-13`).

**A1-2 - BLOCKER - `roundMoney` rejected >2dp values**
Status: **FIXED** - `lib/money.ts:62-75` now performs half-up rounding (extra decimals are rounded, not rejected; `toMinorUnits` remains the validator at lines 24-38). Verified with the runnable check above; callers `app/api/supplier-invoices/route.ts:14` and `app/api/labour-bills/route.ts:14` use `Number(roundMoney(n))` safely now.

**A1-3 - BLOCKER - most assigned modules had no implementation**
Status: **FIXED (code), no automated test** - all four previously missing areas now have code:

| Area | Evidence |
|---|---|
| Supplier quotation classification/tax/payment terms | `app/api/quotations/route.ts:96-165` (`validateClassification` 96, tax rate 101-105, payment term 144-151); UI `app/quotations/page.tsx:270-290` |
| Contractor bill classification | `app/api/contractor-bills/route.ts:8-9,54,87-125` (inherits from WO, GST split, payment term, snapshots). The contractor-bill **list** endpoint is nevertheless broken - see N-16. |
| Labour-cost report | `lib/paymentReports.ts:167-207` (`buildLabourCost`); `app/api/payables/reports/route.ts` (`type=labour`); `app/payment-reports/page.tsx` labour tab |
| Supplier/contractor payables report | existing payables reports + `partyType` filter (`lib/paymentReports.ts:14-20`), contractor register |

**A1-4 - MAJOR - tax components not persisted consistently for unknown place of supply**
Status: **FIXED** - `app/api/supplier-invoices/route.ts:231,244-247`: when supply type is UNKNOWN all components (including UTGST) are set to 0 and `lineTax = 0`, so header tax equals `CGST+SGST+UTGST+IGST`; the unresolved rate stays in the line snapshot. Same rule in `app/api/labour-bills/route.ts:115-117`.

**A1-5 - MAJOR - AP auto-create swallowed**
Status: **FIXED** - `app/api/supplier-invoices/[id]/route.ts:109-134`: the payable insert is inside the approval transaction with no `try/catch`; comment at line 110 states approval aborts if AP fails, and `payableId` is written back at line 133. Idempotency check at 111-114.

**A1-6 - MAJOR - Labour billing UI thin**
Status: **FIXED (minor residuals)** - `app/labour-billing/page.tsx` (latest version, 26 KB) now has search + status filter (183-188), pagination (224-230), master dropdowns for contractor/project/department/work location/cost centre/GST slab/payment terms (242-272), currency formatting `₹` + `en-IN` (line 31), dark-theme classes on all inputs (line 24), loading/empty states (164, 207), and a detail drawer with submit/approve/reject (317-345).
Residuals (MINOR): no required markers on the form; dropdowns are independent master lists (no project→department dependency); line amounts in the table/detail still use `toLocaleString`/`toFixed(2)` instead of `money()` (lines 289, 356, 358).

**A1-7 - MINOR - quotation comparison header/body mismatch**
Status: **STILL PRESENT** - `app/quotation-comparison/page.tsx:160-162` has 7 `<th>`; each row has 8 `<td>` (extra action cell at line 177).

**A1-8 - MINOR - malformed reminder message**
Status: **PARTIAL** - `app/api/payables/reminders/run/route.ts:58` now reads `` `Rs. ${outstanding} outstanding on bill ... due ${dueDate}.` `` (content fixed) but the line is still mis-indented relative to its block.

**A1-9 - MINOR - BOM bytes prepended to edited files**
Status: **STILL PRESENT** - BOM at the start of `app/api/material-returns/route.ts`, `app/api/purchase-returns/route.ts`, `app/api/stock-issues/route.ts`, `app/labour-billing/page.tsx`, `lib/inventoryClassification.ts` in the snapshot. (`lib/menu.ts` BOM was cleaned.)

### Agent 2

**A2-1 - BLOCKER - `project-cost-summary` used non-existent `projects.budget`**
Status: **FIXED** - `app/api/reports/project-cost-summary/route.ts:29-35` selects `COALESCE((SELECT SUM(COALESCE(cc.budgetAmount,0)) FROM cost_centres cc WHERE cc.companyId=p.companyId AND cc.projectId=p.id),0) AS budgetAmount`; no `p.budget` reference remains.

**A2-2 - BLOCKER - `getWeightedAvgCost` could never return a cost**
Status: **FIXED** - `lib/inventoryClassification.ts:90-113` reads `stock_ledger.unitCost` for costed receipts (`SUM(qtyDelta*unitCost)/SUM(qtyDelta)`, lines 96-104) and falls back to `products.price` (107-112), returning `null` when no cost is known. Columns exist (`stock_ledger.unitCost`, `products.price`).
Residual limitation (pre-existing, disclosed): GRN posting does not pass a unit cost (`app/api/grn/[id]/route.ts:90-93` calls `postStockEvent` without `unitCost`), so the ledger cost is usually null and reports fall back to the product master price. Reports label the basis and expose unknown-cost quantity separately.

**A2-3 - BLOCKER - progress doc claimed completed modules with no code and no tests**
Status: **STILL PRESENT** - the doc was rewritten twice but still makes claims the code contradicts, and no automated test backs any claim:
- `docs/AGENT_2_INVENTORY_PROJECT_PROGRESS.md:72,76` say `unitCostSnapshot` was a "non-existent column" that was "removed"; `0070` (lines 12) and `database/postgres/tenant.sql:2265` still define it.
- `docs/AGENT_2_INVENTORY_PROJECT_PROGRESS.md:45,74,79` say transfer `binId`/`toBinId` columns do not exist and bin attribution is deferred; `0070:54-55` and `tenant.sql:2286-2287` define them, and `app/api/stock-transfers/[id]/route.ts:67-68` uses them.
- `docs/AGENT_2_INVENTORY_PROJECT_PROGRESS.md:78,99` say `fulfilledByIssueId` is missing; `0070:44` and `tenant.sql:2276` define it (the code simply does not use it - `app/api/reservations/[id]/route.ts:113`).
- `docs/AGENT_2_INVENTORY_PROJECT_PROGRESS.md:11` says `applyInventoryClassificationColumns` is "guarded for missing columns"; the code now fails loudly (`lib/inventoryClassification.ts:115-131`).
- Gates `:84-86` record `tsc`/eslint/build PASS - independently confirmed for tsc/build and for eslint on a subset - and `:87-90` claim "55/55 checks PASS" from a runtime probe with no recorded output (section 2).

**A2-4 - MAJOR - classification writes silently discarded when columns missing**
Status: **FIXED** - `lib/inventoryClassification.ts:115-131` no longer swallows errors, and every header table it writes to has the columns in `0070`/`tenant.sql` (`stock_issues`, `material_returns`, `stock_adjustments`, `purchase_returns`, `stock_reservations`, `quality_inspections`, `dmr_entries`).
Residual: `app/api/reservations/route.ts:93-95` still has `catch { /* older schemas */ }` around the `projectId` update, and template drift remains for the 0063-0067-only columns (section 6).

**A2-5 - MAJOR - reservation `fulfill` did not verify the issue consumed the reservation**
Status: **FIXED** - `app/api/reservations/[id]/route.ts:70-90`: requires `issueId`, loads the company-scoped issue, requires product/warehouse match for every open item (82-84), and requires net issued quantity >= reserved quantity (85-89); expired reservations are refused (63-68); RESERVED is decremented without incrementing AVAILABLE (104-109).
Residual (MINOR): no persisted link (`fulfilledByIssueId` unused), and a multi-product reservation cannot be fulfilled by a single issue because all open items must match that issue.

**A2-6 - MAJOR - transfer bin support could not persist**
Status: **PARTIAL** - `0070` adds `stock_transfers.binId/toBinId`, and `app/api/stock-transfers/[id]/route.ts:67-68,86` accepts and threads them into posting/reversal (`lib/transferPosting.ts:14-15,40-44`). Create still does not persist them and `app/api/stock-transfers/route.ts:82-85` still claims the columns do not exist (stale). Bin can be supplied at dispatch/receipt, not at create.

**A2-7 - MAJOR - reports had no UI and relied on missing columns**
Status: **PARTIAL** - five report pages exist (`app/consumption/reports/page.tsx` + department/location/cost-centre/project-cost pages) built on `components/CostReportPage.tsx`, but they call a **different** endpoint (`/api/consumption/reports`, `components/CostReportPage.tsx:63`) than the four audited `/api/reports/*` endpoints, which still have **no UI consumer** (grep of `*.tsx` for those paths: none). The `/consumption/reports` index is also **not linked in the menu** (`lib/menu.ts:130-138`), so the pages are reachable only by URL.

**A2-8 - MINOR - encoding corruption and BOM**
Status: **STILL PRESENT** - `app/api/material-returns/route.ts:20` still contains 3 U+FFFD replacement characters (`Usable ?+' AVAILABLE, Damaged ?+' DAMAGED, Scrap ?+' LOST`); BOM remains in the files listed under A1-9.

**A2-9 - MINOR - `resolveEffectiveProjectId` called per line and result discarded**
Status: **STILL PRESENT** (3 routes) - `app/api/material-returns/route.ts:131`, `app/api/purchase-returns/route.ts:113`, `app/api/stock-adjustments/route.ts:113`. (Reservations was cleaned.)

**A2-10 - MINOR - `getWeightedAvgCost` called twice in stock-issues**
Status: **FIXED** - a single call remains at `app/api/stock-issues/route.ts:184`.

**A2-11 - MINOR - error messages lost interpolated values**
Status: **STILL PRESENT** - `app/api/stock-issues/route.ts:112,121,131` return generic `Product not found` / `Warehouse not found` / `Contractor not found` without the id.

---

## 2. Test evidence audit (claims vs evidence)

| Claim | Source | Verdict |
|---|---|---|
| `npx tsc --noEmit` PASS | `docs/AGENT_1_PROCUREMENT_FINANCE_PROGRESS.md:56`, `docs/AGENT_2_INVENTORY_PROJECT_PROGRESS.md:84` | **Supported** - independently reproduced (exit 0). |
| `npm run build` FAIL (Turbopack junction) / `next build --webpack` PASS | `docs/AGENT_1_PROCUREMENT_FINANCE_PROGRESS.md:57-58`, `docs/AGENT_2_INVENTORY_PROJECT_PROGRESS.md:86` | **Supported for webpack** - independently reproduced `npx next build --webpack` PASS (exit 0, 215 pages). The Turbopack failure is environmental and was not re-run. |
| `npm run lint` FAIL (repo-wide debt) | `docs/AGENT_1_PROCUREMENT_FINANCE_PROGRESS.md:59` | **Plausible, not fully verified** - targeted ESLint on the key changed files passes; a repo-wide run was not repeated. |
| `npx eslint` on changed/touched files PASS | `docs/AGENT_2_INVENTORY_PROJECT_PROGRESS.md:85` | **Partially supported** - passes on the subset I ran; no artifact and not all changed files were checked. |
| Runtime probe 55/55 checks PASS, QA rows removed | `docs/AGENT_2_INVENTORY_PROJECT_PROGRESS.md:87-90` | **Partially evidenced, not reproducible** - the probe script exists at `tmp/agent2/probe.mjs` (gitignored, 27 KB), but it requires `SUPABASE_ACCESS_TOKEN` and runs against the production tenant schema; the only log artifact (`_probe3100.log`, gitignored) contains the server startup, not the PASS/FAIL output. No committed automated test. |
| Migrations 0063-0067 applied to both live tenant schemas and recorded in `platform.schema_migrations` | `docs/AGENT_2_HANDOFF.md:7-19` | **UNVERIFIABLE** - no database access in this audit; the template does not contain them (section 6). |
| Migration list "0058 + 0070" and "tenant.sql mirrored 0058 + 0070" | `docs/AGENT_1_PROCUREMENT_FINANCE_PROGRESS.md:35-44` | **Outdated** - there are now 0058-0061 plus 0070, and `tenant.sql` mirrors 0058-0061 + 0070 (not 0063-0067). |
| "Agent 2 branch ... was not merged into this worktree" | `docs/AGENT_1_PROCUREMENT_FINANCE_PROGRESS.md:75` | **Outdated** - merged at `0886ad8`. |
| Transfer bin / reservation fulfill "deferred" | `docs/AGENT_2_HANDOFF.md:158-166` | **Outdated** - both are implemented (with residuals A2-5/A2-6). |

No test file, log, screenshot or CI artifact was committed by either agent for the new modules. The only committed test evidence is the gate-table prose, which this audit partially reproduced.

---

## 3. Requirement matrix

Legend: **DONE** = code present end-to-end; **PARTIAL** = code present but a listed gap; **MISSING** = no code. "No test" applies to every row - neither agent added an automated test.

### Agent 1 - Procurement / Finance / Billing

| # | Requirement | Status | Evidence |
|---|---|---|---|
| 1 | Supplier quotation → PO integration (classification, tax slab, payment terms) | DONE, no test | `app/api/quotations/route.ts:96-165`; `app/api/po/route.ts:83-128` (quotation status + remaining qty guard); `app/quotations/page.tsx:270-290`; `app/quotation-comparison/page.tsx:177` |
| 2 | GRN/MRN → supplier invoice + three-way matching | DONE, no test | `app/api/supplier-invoices/route.ts:100-124` (supplier match), `174-218` (over-billing cap); `lib/supplierInvoiceMatch.ts`; approval gate `app/api/supplier-invoices/[id]/route.ts:71-76` |
| 3 | Classification inheritance (quotation, supplier invoice, contractor bill) | DONE in APIs; contractor UI missing | Quotation `app/api/quotations/route.ts:96`; SI `app/api/supplier-invoices/route.ts:100-140`; contractor `app/api/contractor-bills/route.ts:54`; no contractor-bill UI fields |
| 4 | GST slab selection + immutable snapshots | DONE, no test | SI `app/api/supplier-invoices/route.ts:163-251`; quotation `app/api/quotations/route.ts:101-105`; contractor `app/api/contractor-bills/route.ts:87-125`; labour `app/api/labour-bills/route.ts:82-146` |
| 5 | Payment terms / due date / payable tracking | DONE, no test | SI `app/api/supplier-invoices/route.ts:257-269`; contractor `app/api/contractor-bills/route.ts:107-113`; labour `app/api/labour-bills/route.ts:132-141`; AP sync `app/api/supplier-invoices/[id]/route.ts:189-214` |
| 6 | Contractor bills classification; labour billing | DONE (contractor API-only, list broken by N-16; labour UI + workflow) | `app/api/contractor-bills/route.ts` + `[id]`; `app/api/labour-bills/route.ts`; `app/api/labour-bills/[id]/route.ts` (submit/approve/reject, payable); `app/labour-billing/page.tsx` |
| 7 | Reports: GST summary, labour cost, supplier/contractor payables | DONE, no test | `app/api/reports/gst-summary/route.ts`; `lib/paymentReports.ts:94-207`; `app/api/payables/reports/route.ts`; `app/payment-reports/page.tsx` |
| 8 | Shared docs / test evidence | PARTIAL | `docs/AGENT_1_PROCUREMENT_FINANCE_PROGRESS.md` exists but is outdated (section 2); no automated test |

### Agent 2 - Inventory / Project Operations

| # | Requirement | Status | Evidence |
|---|---|---|---|
| 1 | DMR server-side classification | DONE, no test | `app/api/dmr/entries/route.ts`; `app/api/dmr/entries/[id]/route.ts`; columns in `0070` |
| 2 | Material issues | DONE, no test | `app/api/stock-issues/route.ts:168-193` (classification, project/warehouse match, cost, bin, RBAC) |
| 3 | Consumption | DONE, no test | `app/api/consumption/route.ts`; 5 report pages under `app/consumption/reports/` (not in menu) |
| 4 | Reservations | DONE, no test | `app/api/reservations/route.ts`; `app/api/reservations/[id]/route.ts:70-117` (fulfill) |
| 5 | Transfers (bin passthrough) | PARTIAL | `app/api/stock-transfers/[id]/route.ts:67-68,86`; `lib/transferPosting.ts:40-44`; create does not persist bin (`app/api/stock-transfers/route.ts:82-85`) |
| 6 | Returns (material / purchase) | DONE, no test | `app/api/material-returns/route.ts:100-169`; `app/api/purchase-returns/route.ts:94-149` |
| 7 | Quality inspections | DONE (classification), disposition deferred | `app/api/quality-inspections/route.ts:9,53-70,111`; columns in `0065`/`0070`; no stock reposting (documented) |
| 8 | Stock adjustments | DONE, no test | `app/api/stock-adjustments/route.ts:99-141` |
| 9 | Department / location consumption reports | DONE, no test | `app/api/reports/department-consumption/route.ts`; `app/api/reports/location-consumption/route.ts` |
| 10 | Cost-centre budget vs actual | DONE, no test | `app/api/reports/cost-centre-budget-vs-actual/route.ts` |
| 11 | Project cost summary | DONE, no test | `app/api/reports/project-cost-summary/route.ts` |
| 12 | Progress doc / test evidence | PARTIAL | `docs/AGENT_2_INVENTORY_PROJECT_PROGRESS.md` - no automated tests, five claims contradicted (A2-3) |

---

## 4. Phase 11 checklist (UI)

Screens in the merged scope: `/labour-billing` (rewritten), `/consumption/reports` + 4 report pages (new), `/supplier-invoices`, `/quotations`, `/payment-reports` (updated). Only what could be confirmed in code is marked Yes.

| Check | Labour billing | Report pages (`CostReportPage`) | Supplier invoices | Quotations |
|---|---|---|---|---|
| Permanent labels | Yes (headers, `aria-label`s; modal uses placeholder options) | Yes (column labels, `aria-label` on dates) | Yes (`FormSelect` labels) | Partial (mostly placeholder options + `aria-label`) |
| Required markers | **No** (no `*`, no `required`) | n/a (filters) | Yes (`FormSelect ... required` line 549; aria-labels "required" 641-653) | **No** |
| Dependent dropdowns | **No** - independent master lists | n/a | Inherits from GRN but lists are independent | Auto-fills from selected RFQ (`selectRfq`) |
| Loading / empty states | Yes (164, 207) | Yes (PageLoader; loading row 141; empty row 142) | Yes | Yes |
| Search / pagination | Yes (183, 224-230) | n/a (report) | Yes (search + project filter + page) | n/a |
| Dark + light classes | Yes (all inputs, line 24) | Yes (line 35, tables) | Yes (144 dark-class matches) | Yes (shared `input`) |
| Responsive layout | Yes (`grid-cols-2 md:grid-cols-4`, `overflow-x-auto`, `flex-wrap`) | Yes (`overflow-x-auto`, `flex-wrap`) | Yes | Yes |
| Currency formatting | Partial (`₹` + `en-IN` via `money()` line 31, but `toLocaleString`/`toFixed(2)` at 289/356/358) | Partial (en-IN numbers; no `₹` prefix in `formatValue`) | Yes | Yes (`₹` in cells) |
| Navigation entry | Yes (`lib/menu.ts:149`) | **No** - `/consumption/reports` not in menu | Yes | Yes |

---

## 5. Phase 12 checklist (security)

| Check | Verdict | Evidence |
|---|---|---|
| Company isolation | PASS for the new endpoints | Every new/modified query is company-scoped, e.g. `app/api/reports/project-cost-summary/route.ts:26-28,38-42,62-64`; `app/api/labour-bills/[id]/route.ts:18-26,50`; `lib/paymentReports.ts:98-113`; `app/api/consumption/reports/route.ts` inner subqueries. The architecture is schema-per-tenant (`lib/controlDb.ts:8-12,58-66`). Inconsistency: `app/api/reports/route.ts:28-30` still runs unqualified `SELECT *` on products/inventory/movements (schema isolation mitigates, but it is the only report without a company predicate). |
| Project authorization | PARTIAL / N-A | The product has no per-project ACL (no `allowedProjects`/`projectAccess` concept in `lib/`). Transactional routes validate that a project belongs to the company and is consistent with the warehouse (`lib/classification.ts`, `lib/inventoryClassification.ts:28-73`); report project filters are not ownership-validated but are safe because every query also filters `companyId`. |
| RBAC | PASS centrally; action-level gaps | `lib/tenantHandler.ts:16-30,80` enforces the route rule and maps `POST/PUT` + `body.action`/`decision` to permissions; handlers add explicit checks (e.g. `app/api/supplier-invoices/[id]/route.ts:19,48,61`; `app/api/labour-bills/[id]/route.ts:16,56,63,83`; `app/api/dmr/entries/[id]/route.ts:218`). |
| Module permissions | PASS | Route rules carry `moduleKey` (`lib/routePermissions.ts:34-65`) and the subscription check happens in `lib/tenantHandler.ts:17`; `labour-bills`/`labour-billing` map to `po`/`invoices` (52-53), consumption to `stock-issues`/`mis` (65), reports to `reports` (42). |
| Audit logs | PARTIAL | Written by `app/api/labour-bills/[id]/route.ts:95`, `app/api/contractor-bills/[id]/route.ts:70`, `app/api/dmr/entries/[id]/route.ts:241`. **Not** written by supplier-invoice approval (`app/api/supplier-invoices/[id]/route.ts` - only `approval_requests`/`approval_steps`), reservation fulfillment (`app/api/reservations/[id]/route.ts`) or transfer dispatch/reversal (`app/api/stock-transfers/[id]/route.ts`; stock ledger rows are the only trace). |
| Maker-checker | PARTIAL | Enforced: supplier invoices (`app/api/supplier-invoices/[id]/route.ts:63,148`), labour bills (`app/api/labour-bills/[id]/route.ts:65`). **Not enforced**: contractor bills (`app/api/contractor-bills/[id]/route.ts:39-56`), DMR approval (`app/api/dmr/entries/[id]/route.ts:239-242`), stock transfer approval (`app/api/stock-transfers/[id]/route.ts:220`). |

---

## 6. Final migration set consistency

| Check | Result | Detail |
|---|---|---|
| Numbering unique | **PASS** | `0023`-`0037` (`0041` absent, pre-existing), `0038`-`0040`, `0042`-`0058`, `0059`-`0067` (no `0062`), `0070` (no `0068`/`0069`). No two files share a number. |
| Duplicate/incompatible table definitions | **PASS across migrations** | Scan of every `CREATE TABLE` in `database/tenant/*.sql`: no table is defined by two migrations. `labour_bills`/`labour_bill_items` exist only in `0061`, keyed by `labourBillId` (`0061_labour_bills.sql:59-76`). |
| `labour_bills` schema reconciled | **PASS in migrations** | `0061` is the single canonical definition (base + workflow columns); old `0058` no longer defines it. |
| `tenant.sql` matches applied migrations | **FAIL** | `database/postgres/tenant.sql` mirrors only 0058-0061 and 0070 of the recent set. 0063-0067 (committed in `7124cdb`, applied per `docs/AGENT_2_HANDOFF.md`) are absent. More broadly, most migrations after 0037 are not mirrored: e.g. `work_orders`/`contractor_bills` (0052) and `stock_ledger.binId` (0042:60) are missing even though `services/stockService.ts:218` always writes `binId`. A fresh tenant would miss columns/tables that live tenants have. |
| `tenant.sql` can be applied | **FAIL - BLOCKER (N-1)** | The file contains `ALTER TABLE "contractor_bills"` (line 2201) and `ALTER TABLE "labour_bills"` (line 2220) plus `CREATE INDEX ... ON labour_bills` (2227-2228), but it contains **no `CREATE TABLE` for `contractor_bills`, `labour_bills` or `labour_bill_items`** anywhere (verified: of 72 `ALTER TABLE` targets in the file, exactly these two are missing as tables). Provisioning a new tenant from this template will fail. |
| Deployment path applies new migrations | **FAIL** | `scripts/apply-supabase-schema.mjs:116-129` additive list ends at `tenant/0037`; `scripts/local-migrate.mjs:20` targets `database/migrations` (MySQL), not `database/tenant`. New migrations are applied only by manual SQL API runs. |
| Applied migration set | **UNVERIFIABLE** | Only 0058 + 0070 are stated as applied. The merged code requires columns from `0059` (`supplier_invoices.payableId/approvedBy/approvedAt`, `utgstAmount`), `0060` and `0061` (`labour_bills.totalAmount/utgstAmount/payableId/approvedBy/approvedAt`). If those were not applied to a live schema, SI approval and labour billing fail at runtime. Confirm `platform.schema_migrations` per tenant before deploy. |

---

## 7. New findings

### N-1 - BLOCKER - `tenant.sql` can no longer provision a fresh tenant

- File: `database/postgres/tenant.sql:2200-2228`
- Evidence: the template executes `ALTER TABLE "contractor_bills" ...`, `ALTER TABLE "labour_bills" ...` and `CREATE INDEX ... ON "labour_bills"`, but no `CREATE TABLE` for `contractor_bills`, `labour_bills` or `labour_bill_items` exists in the template (or anywhere under `database/postgres/`). `platform.provision_tenant` executes this template verbatim (`scripts/apply-supabase-schema.mjs:153-169`).
- Impact: new tenant provisioning fails (or half-creates a schema) as soon as the template is redeployed.
- Fix: add the `CREATE TABLE IF NOT EXISTS` statements for `contractor_bills`/`contractor_bill_items` (source: `0052_work_orders.sql`) and `labour_bills`/`labour_bill_items` (`0061_labour_bills.sql`) to `tenant.sql` before the `ALTER`s - or mirror the full 0061 file instead of only its `ALTER` section.

### N-16 - BLOCKER - Contractor-bill list endpoint always fails (double-quoted identifiers rewritten to string literals)

- File: `app/api/contractor-bills/route.ts:15-21`
- Evidence: the query uses `w."woNo"`, `b."woId"`, `b."companyId"`, `b."billDate"`. The runtime SQL layer rewrites every query (`lib/sql/index.ts:41-43`), and the rewriter explicitly converts "double-quoted MySQL strings -> single-quoted strings" (`lib/sql/rewrite.ts:8,12`). My runnable probe produced:
  `SELECT "b".*, "w".'woNo' AS "woNo" ... WHERE "b".'companyId' = $1` - invalid Postgres.
- Impact: `GET /api/contractor-bills` always errors; the contractor-bills tab in `app/work-orders/page.tsx:31` cannot load.
- Fix: use unquoted identifiers (`w.woNo`, `b.woId`, ...) as the rest of the codebase does; the catalog handles casing.

### N-2 - MAJOR - `labour_bills.totalAmount` is never written, so the GST-summary labour total is always 0

- Files: `app/api/labour-bills/route.ts:153-157` (INSERT omits `totalAmount`), `database/tenant/0061_labour_bills.sql:32` (`totalAmount` NOT NULL DEFAULT 0), `lib/paymentReports.ts:131` (`COALESCE(l.totalAmount, l.grossAmount + l.taxAmount)`).
- Evidence: because the column is NOT NULL with default 0, `COALESCE` always returns 0; the GST summary reports `totalAmount = 0` for every labour bill even though gross + tax is non-zero.
- Fix: write `gross + tax` into `totalAmount` (and keep it updated), or change the report not to rely on the column.

### N-3 - MAJOR - Applied migration set is unverified and may not satisfy the merged code

- Files: `database/tenant/0059_supplier_invoice_finance.sql`, `0060_contractor_bill_finance.sql`, `0061_labour_bills.sql`; code writing their columns: `app/api/supplier-invoices/[id]/route.ts:133`, `app/api/labour-bills/route.ts:153-157`, `app/api/labour-bills/[id]/route.ts:78`.
- Evidence: the stated applied set is "0058 + 0070"; the handoff separately claims 0063-0067. There is no recorded 0059-0061 application, yet the code writes `payableId`, `approvedBy`, `approvedAt`, `utgstAmount`, `totalAmount` from those files.
- Impact: if 0059-0061 are missing on a live tenant, SI approval and labour billing throw at runtime.
- Fix: verify `platform.schema_migrations` on every tenant schema and record the applied set in deployment notes.

### N-4 - MAJOR - `tenant.sql` does not include the 0063-0067 migrations that were applied

- Files: `database/postgres/tenant.sql` (no 0063-0067 sections), `docs/AGENT_2_HANDOFF.md:17-19`.
- Impact: template drift between live tenants and newly provisioned tenants (missing columns/indexes in section 6). No current code uses the missing columns, so it is a latent break.

### N-5 - MAJOR - New report pages are unreachable from navigation

- Files: `app/consumption/reports/page.tsx` and the four sub-pages exist; `lib/menu.ts:130-138` has no entry for any of them.
- Impact: the feature is reachable only by typing the URL.

### N-6 - MAJOR - Maker-checker not enforced on three approval flows

- Files: `app/api/contractor-bills/[id]/route.ts:39-56`, `app/api/dmr/entries/[id]/route.ts:239-242`, `app/api/stock-transfers/[id]/route.ts:220`.
- Evidence: no `createdBy === user.id` guard (compare `app/api/supplier-invoices/[id]/route.ts:63`, `app/api/labour-bills/[id]/route.ts:65`).
- Impact: a creator with approve permission can approve their own bill/entry/transfer.

### N-7 - MINOR - `stock_issues.unitCostSnapshot` exists but the code says it does not

- File: `app/api/stock-issues/route.ts:172-175`; column added by `0070:12` and `database/postgres/tenant.sql:2265`. Either write it or remove it from the migration.

### N-8 - MINOR - `fulfilledByIssueId` exists but the code says it does not

- File: `app/api/reservations/[id]/route.ts:113`; column added by `0070:44` and `database/postgres/tenant.sql:2276`. The fulfillment link is not persisted.

### N-9 - MINOR - Stale transfer-bin comment; bin not captured at create

- File: `app/api/stock-transfers/route.ts:82-85` (columns now exist via `0070`; create neither accepts nor stores `binId`/`toBinId`).

### N-10 - MINOR - Audit-log gaps on critical actions

- `app/api/supplier-invoices/[id]/route.ts` (approval), `app/api/reservations/[id]/route.ts` (fulfill), `app/api/stock-transfers/[id]/route.ts` (dispatch/receive/reverse) do not call `writeAuditLog`; labour/contractor/DMR do.

### N-11 - MINOR - `/api/reports` has no company predicate

- `app/api/reports/route.ts:28-30`. Schema-per-tenant isolation prevents cross-company leakage, but it is inconsistent with every other report and with defense-in-depth.

### N-12 - MINOR - Reservation fulfillment is limited to single-product/warehouse issues

- `app/api/reservations/[id]/route.ts:80-89`. Every open reservation item must match the one issue's product/warehouse, so multi-line reservations cannot be fulfilled even when the issues collectively consumed them.

### N-13 - MINOR - Labour detail amounts bypass `money()`

- `app/labour-billing/page.tsx:356,358` (`toFixed(2)` for rate/amount).

### N-14 - MINOR - Documentation drift

- `docs/AGENT_1_PROCUREMENT_FINANCE_PROGRESS.md:35-75`, `docs/AGENT_2_INVENTORY_PROJECT_PROGRESS.md:11-100`, `docs/AGENT_2_HANDOFF.md:158-166` describe an earlier state (migration names/count, merge status, deferred features, guarded classification). Rewrite from the final state.

### N-15 - MINOR - Supplier-invoice payable stores inconsistent amounts

- `app/api/supplier-invoices/[id]/route.ts:128`: `billAmount = subtotal` but `approvedAmount = netPayable = totalAmount` (incl. tax). Any report using `billAmount` understates the liability versus `netPayable`. Document which field is the liability, or set `billAmount = totalAmount`.

---

## 8. Verdict

**PRODUCTION READY: NO**

Reasons (in priority order):

1. **N-1 (BLOCKER):** `database/postgres/tenant.sql` references `contractor_bills` and `labour_bills` that it never creates - new tenant provisioning fails.
2. **N-16 (BLOCKER):** `GET /api/contractor-bills` builds invalid Postgres because double-quoted identifiers are rewritten to string literals - the contractor-bill module cannot be listed.
3. **X-3 / A2-3 (MAJOR):** no automated test exists for any merged module; progress-doc claims are partly contradicted by the code, and the 55/55 runtime-probe claim has no recorded output and is not reproducible from the repo.
4. **X-2 (PARTIAL):** ~30 files remain uncommitted and the tree was being edited during this audit; the current commit does not contain all reviewed work.
5. **N-3 / N-4 (MAJOR):** applied migration set is unverified, and `tenant.sql` does not match what was applied; the deployment script still stops at 0037.
6. **N-6 (MAJOR):** maker-checker is missing on contractor bills, DMR and stock transfers.
7. **N-5 (MAJOR):** the new report UI is not reachable from the menu.
8. Remaining MINORs (A1-7, A1-8, A1-9/A2-8, A2-9, A2-11, N-2, N-7-N-15).

Most of the previous audit's code-level blockers are otherwise resolved: `roundMoney` rounds correctly (verified), all eight Agent 1 modules and all twelve Agent 2 modules now have code, the broken project-cost-summary and weighted-average cost queries are fixed, AP creation is transactional, and `labour_bills` has a single canonical schema. A production-ready verdict would need: N-1 and N-16 fixed, the applied migration set confirmed and `tenant.sql` synchronized, at least one runnable test per business rule with recorded results, maker-checker on all approval flows, and the work committed.
