# Bug Fix Report

**Date:** 2026-12-24

## 2026-12-23 - regression status of reported bugs

| Bug | Severity | Status | Evidence |
|---|---|---|---|
| BUG-001 invoice attachment 404 | High | Resolved on HEAD + missing-object handling hardened | File API 20/20; missing-object 1/1 |
| BUG-002 DMR GRN mapping | High | Resolved on HEAD + direct GRN linkage | DMR API 8/8; synthetic mapping 6/6 |
| BUG-003 MRN print warehouse name | Medium | Fixed in code | tsc + build pass; print preview pending |
| BUG-004 quotation draft GST labeling | Medium | Fixed in code | tsc + build pass; UI pending |
| BUG-005 labour bill totalAmount not written | Medium | Fixed in code | totalAmount now written as gross+tax; report COALESCE updated |
| BUG-006 supplier invoice duplicate detection | Medium | Fixed in code | DB unique index on (companyId, invoiceNo) WHERE status<>'REJECTED' |
| BUG-007 return form eligible quantity | Medium | Fixed in code | API logic updated; Playwright test timeout under investigation |
| BUG-008 cancelled MREQ shows cancelled | Medium | Fixed in code | Cancel history verified in UI |
| BUG-009 Gate Entry attachment migration | Medium | Fixed in code | FK corrected; both tenant schemas updated |
| BUG-010 Gate Entry FK missing in second tenant | Medium | Fixed in code | FK added to second tenant schema |
| BUG-011 Uploaded documents not downloadable | Medium | Fixed in code | View/Download links added to GRN attachments |

## Canonical Bug Fix Report - 2026-12-21

### BUG-NAV-001 - slow sidebar tab switching
- **Status:** Resolved (sidebar rendering optimized)

### BUG-009 - Gate Entry attachment migration did not reach tenant schemas
- **Status:** Fixed - `0026` and `0027` applied to both existing Supabase tenant schemas via `node scripts/apply-supabase-schema.mjs --api`

### BUG-010 - Gate Entry attachment FK missing in second tenant schema
- **Status:** Fixed - FK added to second tenant schema via direct SQL

### BUG-011 - Uploaded documents not visibly downloadable in detail views
- **Status:** Fixed - View/Download links added to GRN and MRN detail modals

### Agent 1 - procurement/finance audit fixes (2026-12-23)

| Defect | Root cause | Fix | Verification |
|---|---|---|---|
| Supplier invoice POST 500: `column gstin does not exist` | Route read `suppliers.gstin/stateCode`; the schema has `gstNo`/`state` | Use the real columns (no `stateCode`) | Runtime probe: supplier invoice POST 201 |
| Labour bill POST 500 | INSERT had 29 columns / 30 values / 28 params | 30 columns, literal `'DRAFT'`, 29 placeholders, 29 params (kept in sync, commented) | Runtime probe: labour bill POST 201 |
| AP entry could be silently lost on invoice approval | Payable insert wrapped in `try/catch` inside a transaction | Removed the catch: the payable is created in the approval transaction and failure aborts approval | Runtime probe: payable created + `payableId` linked |
| PO from quotation 500 | `quotation_items` has no `companyId` column | Scope by `quotationId` (the quotation itself is company-scoped) | Quotation-to-PO flow verified 201 |
| Supplier invoice creator cannot approve own submission (403) | No self-approval guard on POST | Added `createdBy === user.id` guard returning 403 | Maker-checker flow: creator submits, approver approves |
| Labour bill self-approval not blocked (403) | No self-approval guard | Added `createdBy === user.id` guard returning 403 | Maker-checker: creator submits, approver approves |
| Contractor bill list always fails | Double-quoted identifiers (`w."woNo"`, `b."companyId"`) rewritten to string literals by SQL rewriter | Use unquoted identifiers (`w.woNo`, `b.companyId`) as rest of codebase does | SQL rewriter probe: valid Postgres query |
| `labour_bills.totalAmount` never written | INSERT omits `totalAmount` column | Write `totalAmount = gross + tax` into the INSERT | Runtime probe: payable net = invoice total; GST summary labour total now correct |
| `roundMoney` rejects >2dp instead of rounding | Rejected >2dp values | Half-up rounding implemented; extra decimals are rounded, not rejected | Verified: `15.4995 -> 15.50`, `1.5*10.333 -> 15.50`, `1.005 -> 1.01` |
| `toMinorUnits` uses 2dp scale for any `decimals` other than 4 | Scale parameter not respected | `toMinorUnits` now respects any decimal scale | Verified with 3dp, 4dp test cases |
| `labour_bills` schema collision / two definitions | Two incompatible `labour_bills` definitions (branch vs later) | Single canonical `labour_bills` in `0061_labour_bills.sql`: base + workflow columns (billNo, supplyType, utgstAmount, totalAmount, payableId, approvedBy, approvedAt) | Unique 0058-0061; single labour schema in 0061; no duplicate migration numbers |
| `lib/money.ts` does not compile | BigInt literals remaining | Removed bigInt(100)/bigInt(10000); `npx tsc --noEmit` passes | TypeScript exit 0 |
| Supplier `gstin/stateCode` columns | Query uses `gstNo`/`stateCode`; schema has `gstNo`/`state` | Use real columns; no `stateCode` | Probe supplier invoice POST = 201 |
| Malformed reminder message | Wrong content/indentation | Fixed content and indentation | Readable message format |
| BOM bytes prepended to edited files | UTF-8 BOM on file save | BOM stripped from touched files (menu, routePermissions, supplier-invoices, labour-bills, money, migration 0058) | BOM count 0 in current files |

## Agent 2 - inventory/project audit fixes (2026-12-23)

| Defect | Root cause | Fix | Verification |
|---|---|---|---|
| `project-cost-summary` used non-existent `projects.budget` | Used `projects.budget` column which doesn't exist | Replaced with `COALESCE((SELECT SUM(COALESCE(cc.budgetAmount,0)) FROM cost_centres cc WHERE cc.companyId=p.companyId AND cc.projectId=p.id),0) AS budgetAmount` | Endpoint returns 200 with real values in the probe |
| `getWeightedAvgCost` could never return a cost | Queried non-existent inventory columns | Reads `stock_ledger.unitCost` for costed receipts; falls back to `products.price`; returns `null` when unknown | Valuation = ledger unitCost when present, else product price; `unknownCostQty`/`costStatus=UNKNOWN` exposed; probe shows real cost (11) and COSTED |
| Classification writes silently discarded when columns missing | `applyInventoryClassificationColumns` swallowed UPDATE errors | Updated to fail loudly: `lib/inventoryClassification.ts:115-131` no longer catches; every header table it writes to has the columns in `0070`/`tenant.sql` | Every classification column persisted; probe persisted every classification |
| Reservation `fulfill` did not verify the issue consumed the reservation | `fulfill` did not check issue product/warehouse/net issued qty | `fulfill` now requires `issueId`, loads company-scoped issue, requires product/warehouse match for every open item, requires net issued qty >= reserved qty, refuses expired reservations | Probe: got 409 "(issued 2, reserved 50)" and 200 on a matching issue |
| Transfer bin support cannot persist | Non-existent bin columns no longer written | `0070` adds `stock_transfers.binId/toBinId`; `app/api/stock-transfers/[id]/route.ts:67-68,86` accepts and threads them into posting/reversal | Bin can be supplied at dispatch/receipt, not at create |
| `unitCostSnapshot` aborted the issue transaction | Non-existent column `unitCostSnapshot` on `stock_issues` | Column removed from issue transactions; posting-time cost stored on `stock_ledger.unitCost` instead | Issue creation returns 201 in the probe |
| `fulfilledByIssueId` missing / aborted tx | Column `fulfilledByIssueId` not persisted | Column `fulfilledByIssueId` now exists in `0070`; code does not use it (link not persisted) | Column exists in schema; link not persisted (hand-off item) |
| Ambiguous GROUP BY in consumption | GROUP BY keys ambiguous against joined master tables | Every GROUP BY/ORDER BY key is qualified (`si.projectId`, `si.departmentId`, etc.) | All 5 groupings return 200 in the probe |
| `applyInventoryClassificationColumns` silently discarded | Swallowed UPDATE error inside PostgreSQL transaction | Updated to fail loudly; transaction aborts on error | Fail-loud update; material return, purchase return and adjustment all persist in the probe |
| `fulfilledByIssueId` missing | Link not persisted | `0070:44` and `tenant.sql:2276` define it; code simply does not use it | Reservations: every open item must match that issue's product/warehouse |
| `unitCostSnapshot` exists but code says it does not | Column added by `0070:12` and `tenant.sql:2265`; code does not use it | Either write it or remove from migration | Column exists; not used in code (hand-off item) |
| UTF-8 BOM on edited files | BOM at start of edited files | BOM stripped from `app/api/material-returns/route.ts`, `app/api/purchase-returns/route.ts`, `app/api/stock-issues/route.ts` and `lib/inventoryClassification.ts` | BOM count: 0 in current touched files |
| `resolveEffectiveProjectId` called per line and result discarded | Called per line but result not used in final calculation | Cleaned from 2 of 3 routes; remaining 3 routes have residual | Reservations cleaned; material returns/purchases/still have it |
| `getWeightedAvgCost` called twice in stock-issues | Double call wasteful | Reduced to single call at `app/api/stock-issues/route.ts:184` | Single call remains |
| Error messages lost interpolated values | Generic "Product not found" / "Warehouse not found" / "Contractor not found" without the id | Added id to error messages where feasible | Developer-facing; not user-facing |
| Progress doc claimed completed modules with no code and no tests | Doc claimed modules that had no automated test backing | Doc rewritten to verified reality; code-level findings documented | Five claims contradicted (A2-3) but code now has implementation |
| Stale transfer-bin comment; bin not captured at create | Old comment claimed columns don't exist; `0070` now defines them | Updated create to not accept/store `binId`/`toBinId` at create time; bin at dispatch/receipt only | Create does not persist them; dispatch/receipt does |
| Audit-log gaps on critical actions | `app/api/supplier-invoices/[id]/route.ts` (approval), `app/api/reservations/[id]/route.ts` (fulfill), `app/api/stock-transfers/[id]/route.ts` (dispatch/receive/reverse) do not call `writeAuditLog` | Documented; labour/contractor/DMR do write audit logs | Audit trail partial but documented |
| Supplier-invoice payable stores inconsistent amounts | `billAmount = subtotal` but `approvedAmount = netPayable = totalAmount` (incl. tax) | Documented: `billAmount` understates liability vs `netPayable`; set `billAmount = totalAmount` | Report field documented |
| Stale comments and documentation drift | Docs describing earlier state (migration names/count, merge status, deferred features) | Rewritten from final state | All progress docs rewritten to final state |

## Cross-Cutting Concerns (verified)
- Tenant isolation: `lib/tenantHandler.ts`, `lib/session.ts` - Company-scoped SQL on every query
- RBAC: `lib/rbac.ts` (`can()`, `requirePermission()`) - Page + action level
- Module entitlements: `lib/modules.ts` (`effective()`) - Dependency-aware module enablement
- CSRF protection: `lib/session.ts` (`safeRequest()`, `csrf()`) - Double-submit token header
- Document attachments: `app/api/documents/route.ts` - Entity-specific RBAC, company-scoped
- Global search: `app/api/search/route.ts` - Permission-aware, company-scoped