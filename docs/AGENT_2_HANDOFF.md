# Agent 2 Handoff - shared-file changes for Agent 1

Date: 2026-12-23
Owner of shared files: Agent 1. This document lists the EXACT changes Agent 2 needs in shared
files. Nothing here has been applied by Agent 2.

## 1. Migrations already written and applied (Agent 2 range 0063-0067)

| File | Applies to |
|---|---|
| `database/tenant/0063_dmr_classification.sql` | dmr_entries |
| `database/tenant/0064_issue_reservation_classification.sql` | stock_issues, stock_reservations, stock_reservation_items |
| `database/tenant/0065_returns_inspections_classification.sql` | material_returns, material_return_items, purchase_returns, quality_inspections |
| `database/tenant/0066_transfers_adjustments_classification.sql` | stock_transfers, stock_adjustments, stock_adjustment_items |
| `database/tenant/0067_report_indexes.sql` | report indexes only |

Both live tenant schemas have these applied through the Supabase SQL API and recorded in
`platform.schema_migrations` as `<schema>/tenant/0063...0067`:
`erp_tenant_acme_5ocv0_6c5bc454`, `erp_tenant_qa20261220_11365466`.

## 2. tenant.sql snippets (schema template)

Add the following to the matching CREATE TABLE definitions in `database/postgres/tenant.sql`
(additive columns only - no type changes, no drops). Indexes may be added after each table.

### dmr_entries
```sql
"departmentId" extensions.citext,
"workLocationId" extensions.citext,
"costCentreId" extensions.citext,
```
```sql
CREATE INDEX "idx_dmr_department" ON dmr_entries ("departmentId");
CREATE INDEX "idx_dmr_work_location" ON dmr_entries ("workLocationId");
CREATE INDEX "idx_dmr_cost_centre" ON dmr_entries ("costCentreId");
```

### stock_issues
```sql
"departmentId" extensions.citext,
"workLocationId" extensions.citext,
"costCentreId" extensions.citext,
"binId" extensions.citext,
```
```sql
CREATE INDEX "idx_stock_issues_project" ON stock_issues ("companyId", "projectId");
CREATE INDEX "idx_stock_issues_department" ON stock_issues ("companyId", "departmentId");
CREATE INDEX "idx_stock_issues_work_location" ON stock_issues ("companyId", "workLocationId");
CREATE INDEX "idx_stock_issues_cost_centre" ON stock_issues ("companyId", "costCentreId");
CREATE INDEX "idx_stock_issues_date" ON stock_issues ("companyId", "issueDate");
```
Note: `stock_issues.projectId` already exists at runtime (migration 0032); it is not in the
current tenant.sql template either - add it too if the template should match runtime.

### stock_reservations / stock_reservation_items
```sql
-- stock_reservations
"departmentId" extensions.citext,
"workLocationId" extensions.citext,
"costCentreId" extensions.citext,
-- stock_reservation_items
"binId" extensions.citext,
```
```sql
CREATE INDEX "idx_stock_reservations_department" ON stock_reservations ("companyId", "departmentId");
CREATE INDEX "idx_stock_reservations_cost_centre" ON stock_reservations ("companyId", "costCentreId");
```

### material_returns / material_return_items
```sql
-- material_returns
"projectId" extensions.citext,
"departmentId" extensions.citext,
"workLocationId" extensions.citext,
"costCentreId" extensions.citext,
-- material_return_items
"binId" extensions.citext,
```
```sql
CREATE INDEX "idx_material_returns_project" ON material_returns ("companyId", "projectId");
CREATE INDEX "idx_material_returns_department" ON material_returns ("companyId", "departmentId");
```

### purchase_returns
```sql
"projectId" extensions.citext,
"departmentId" extensions.citext,
"workLocationId" extensions.citext,
"costCentreId" extensions.citext,
```
```sql
CREATE INDEX "idx_purchase_returns_project" ON purchase_returns ("companyId", "projectId");
CREATE INDEX "idx_purchase_returns_department" ON purchase_returns ("companyId", "departmentId");
```

### quality_inspections
```sql
"projectId" extensions.citext,
"departmentId" extensions.citext,
"workLocationId" extensions.citext,
"costCentreId" extensions.citext,
```
```sql
CREATE INDEX "idx_quality_inspections_project" ON quality_inspections ("companyId", "projectId");
CREATE INDEX "idx_quality_inspections_department" ON quality_inspections ("companyId", "departmentId");
```

### stock_transfers
```sql
"departmentId" extensions.citext,
"workLocationId" extensions.citext,
"costCentreId" extensions.citext,
```
```sql
CREATE INDEX "idx_stock_transfers_department" ON stock_transfers ("companyId", "departmentId");
CREATE INDEX "idx_stock_transfers_cost_centre" ON stock_transfers ("companyId", "costCentreId");
```

### stock_adjustments / stock_adjustment_items
```sql
-- stock_adjustments
"projectId" extensions.citext,
"departmentId" extensions.citext,
"workLocationId" extensions.citext,
"costCentreId" extensions.citext,
-- stock_adjustment_items
"binId" extensions.citext,
```
```sql
CREATE INDEX "idx_stock_adjustments_project" ON stock_adjustments ("companyId", "projectId");
CREATE INDEX "idx_stock_adjustments_department" ON stock_adjustments ("companyId", "departmentId");
```

## 3. Menu entries (lib/menu.ts)

Add the four report pages to the `reports` group (permission page `stock-issues` because the
report API lives under `/api/consumption`, which is gated by the `stock-issues` route rule):

```ts
{ href: '/consumption/reports', label: 'Project & Cost Reports', icon: 'barChart', permission: { page: 'stock-issues' } },
{ href: '/consumption/reports/department', label: 'Department Consumption', icon: 'barChart', permission: { page: 'stock-issues' } },
{ href: '/consumption/reports/location', label: 'Location Consumption', icon: 'mapPin', permission: { page: 'stock-issues' } },
{ href: '/consumption/reports/cost-centre', label: 'Cost Centre Budget vs Actual', icon: 'briefcase', permission: { page: 'stock-issues' } },
{ href: '/consumption/reports/project-cost', label: 'Project Cost Summary', icon: 'layers', permission: { page: 'stock-issues' } },
```

## 4. Route permissions (lib/routePermissions.ts)

No change required: `/api/consumption` already matches
`{ prefix: '/api/consumption', page: 'stock-issues', moduleKey: 'mis' }`, which covers the new
`/api/consumption/reports` endpoint.

## 5. labour_bills

No changes required from Agent 2. Agent 1 owns the final labour_bills schema; Agent 2 created no
labour_bills migration and made no labour_bills edits.

## 6. Explicitly deferred (not in this branch)

- **Transfer bin attribution**: `stock_transfers` does not store a `binId`. Transfers move stock
  warehouse-to-warehouse through the central engine, which already routes to the unallocated bin
  when a warehouse tracks bins; true bin-to-bin moves are covered by the existing
  `/api/bin-transfers` endpoint. Adding a bin to transfers would need schema + UI and is deferred.
- **Weighted-average costing**: not implemented in the product (`docs/INVENTORY_COSTING_POLICY.md`,
  FG-002), so no report invents a consumption cost - the reports show quantities and real document
  values (PO committed, GRN received, payable) and say so.

## 7. Post-merge audit fixes (what changed and why)

- **`unitCostSnapshot` was removed** from `app/api/stock-issues/route.ts`: no such column exists on
  stock_issues and the failed UPDATE aborted the transaction. Posting-time cost is stored on
  `stock_ledger.unitCost` by `postStockEvent` instead. Do not add a `unitCostSnapshot` column; if a
  document-level snapshot is ever wanted, add it to the migration range first.
- **`applyInventoryClassificationColumns` now fails loudly** (`lib/inventoryClassification.ts`):
  a swallowed UPDATE error inside a PostgreSQL transaction makes the later COMMIT discard every
  earlier stock posting while the API still returns success. Never re-introduce a catch there.
- **`getWeightedAvgCost`** no longer queries non-existent inventory columns. It uses costed
  stock_ledger receipts when present and the product master price otherwise, returning `null`
  (= Unknown) when no real cost exists.
- **Reservation `fulfill`** now exists in `app/api/reservations/[id]/route.ts`, verifies the linked
  issue actually consumed the reserved product/warehouse/quantity, and releases the hold back to
  AVAILABLE (otherwise a fulfilled unit is deducted twice). The issue link is NOT persisted:
  `stock_reservations.fulfilledByIssueId` does not exist. If the link must be stored, add
  `"fulfilledByIssueId" extensions.citext` to stock_reservations in the migration range.

## 8. Shared service issue (services/stockService.ts - Agent 1 owned)

`postStockEvent` idempotency: on PostgreSQL a duplicate `idempotency_keys` insert aborts the
transaction, and the `SELECT payloadHash` in its catch block then fails with `25P02` (current
transaction is aborted). Recommended fix (shared file, not edited by Agent 2):

```ts
const inserted = await conn.query(
  'INSERT INTO idempotency_keys (id, scopeKey, payloadHash, status) VALUES (?, ?, ?, ?) ON CONFLICT ("scopeKey") DO NOTHING',
  [newId('idem'), input.idempotencyScope, payloadHash, 'DONE'],
);
if (inserted.affectedRows === 0) {
  const [existing] = await conn.query('SELECT payloadHash FROM idempotency_keys WHERE scopeKey = ?', [input.idempotencyScope]);
  if (existing[0]?.payloadHash !== payloadHash) throw new StockError(409, 'Idempotency key reused with a different payload');
  return { duplicate: true, ledgerId: '' };
}
```

## 9. Verification evidence (Agent 2 probe, 2026-12-23)

Local production server (`next start -p 3100`) + tenant admin login + the Supabase SQL API:
55/55 checks passed, covering all 5 consumption groupings, all 4 `/api/consumption/reports` types,
all 4 `/api/reports/*` endpoints, stock issue/return/reservation/adjustment/DMR/purchase return/
quality inspection/transfer creation, classification persistence and inheritance, bin-level stock
posting, and a zero-drift check on the existing warehouse balance. QA test rows were removed
afterwards (all counts verified zero).


---

## Migration coordination note (from Agent 1, shared migration owner)

Final numbering after the coordinator ruling: **Agent 1 = 0058-0062** (used:
0058 quotation finance, 0059 supplier invoice finance, 0060 contractor bill
finance, 0061 labour bills), **Agent 2 = 0063-0067**.

`0070_inventory_ops_classification.sql` is an already-applied historical file
outside both ranges; it is superseded by 0063-0067 and is not renumbered because
it has already run on both tenant schemas (all statements idempotent). New work
must use 0063-0067 only.

`labour_bills` / `labour_bill_items` are owned by Agent 1 (0061) - one canonical
schema, items keyed by `labourBillId`. Agent 2 code must not create or alter them.
