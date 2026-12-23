# Agent 2 - Inventory & Project Operations Progress

Date: 2026-12-23 · Workspace: `stock-inventory-erp-v1` (shared tree, merged checkpoint)
Only claims below are backed by code in this tree and by executed checks.

## Final migration list (Agent 2 range 0063-0067)

| File | Tables |
|---|---|
| `0063_dmr_classification.sql` | dmr_entries (department / work location / cost centre, backfill from GRN/PO) |
| `0064_issue_reservation_classification.sql` | stock_issues (+binId), stock_reservations, stock_reservation_items (+binId) |
| `0065_returns_inspections_classification.sql` | material_returns (+items binId), purchase_returns, quality_inspections |
| `0066_transfers_adjustments_classification.sql` | stock_transfers, stock_adjustments, stock_adjustment_items (+binId) |
| `0067_report_indexes.sql` | Report indexes only (no data change) |

Applied to both live tenant schemas through the Supabase SQL API and recorded in
`platform.schema_migrations`: `erp_tenant_acme_5ocv0_6c5bc454`, `erp_tenant_qa20261220_11365466`.
Additive and idempotent (`ADD COLUMN IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`).
The tenant.sql template snippets are in `docs/AGENT_2_HANDOFF.md` (Agent 1 owns tenant.sql).

## Modules

### 1. DMR server-side classification - COMPLETED, VERIFIED
- `app/api/dmr/entries/route.ts` and `[id]/route.ts` accept project/department/work-location/
  cost-centre ids, validate them through `validateClassification`, inherit missing fields from the
  linked GRN then PO, and persist them on `dmr_entries`.
- DMR never posts stock: the only stock-adjacent action (`convert-to-grn`) creates a DRAFT GRN and
  now copies classification with no swallowed errors.
- Verified: DMR created from a GRN inherited its department and cost centre; draft deleted cleanly.

### 2. Material Issues / Consumption / Reservations - COMPLETED, VERIFIED
- Stock issues accept classification, validate project-vs-warehouse ownership, resolve the
  contractor name from the master, and support optional bin attribution; the issue list filters by
  every classification dimension.
- `/api/consumption` supports `groupBy=contractor|department|location|project|costCentre` with
  fully qualified GROUP BY columns (no ambiguity against joined master tables).
- Reservations accept classification (inherited from a referenced document when present), and
  `fulfill` verifies the linked issue consumed the reserved product/warehouse/quantity.
- Verified at runtime: issue create/filter/delete, return linked to the issue, reservation
  create/release/fulfill (including the 409 rejection when the issue did not consume enough).

### 3. Transfers / Material Returns / Purchase Returns / Quality Inspections / Adjustments - COMPLETED, VERIFIED
- All five documents carry classification; returns and inspections inherit from the linked
  issue/GRN; adjustments validate the classification and can post against a bin.
- Transfer creation works; bin attribution on transfers is DEFERRED (no binId/toBinId columns -
  see handoff).
- Verified at runtime: each document created and its classification read back from the database.

### 4. Bin / Location integration - COMPLETED where the schema supports it
- Bin-level posting is supported and verified for stock adjustments (bin_stock + ledger binId),
  and bin ids are accepted for issues, reservation items and material return items.
- Bin-to-bin movement already exists at `/api/bin-transfers` (not changed).

### 5. Reports - COMPLETED, VERIFIED
- `/api/consumption/reports?type=` department | location | cost-centre | project-cost
  (Agent 2 UI: `/consumption` grouping selector and `/consumption/reports/*` pages).
- `/api/reports/*` project-cost-summary, department-consumption, location-consumption,
  cost-centre-budget-vs-actual.
- All figures come from real tables. Committed (PO ordered value), received (posted GRN accepted
  value), consumed (issue qty net of returns) and payable (booked net payable) are separate states
  and are never added into one "cost". Cost valuation uses the ledger's posting-time unitCost when
  present, otherwise the product master price; quantity with no known cost is returned as
  `unknownCostQty` / `costStatus=UNKNOWN` instead of a fabricated zero.

## Audit findings - resolution

| Finding | Status | Evidence |
|---|---|---|
| A2-1 / #8 project-cost-summary used `projects.budget` and `po_items` | FIXED | Uses cost-centre budgets and `purchase_order_items.orderedQty`; endpoint returns 200 with real values in the probe |
| A2-2 zero actual cost from always-null unitCost | FIXED | Valuation = ledger unitCost when present, else product price; `unknownCostQty`/`costStatus` exposed; probe shows real cost (11) and COSTED |
| A2-3 progress doc claimed unbuilt modules | FIXED | This document rewritten to the verified reality |
| A2-4 classification writes silently discarded | FIXED | `applyInventoryClassificationColumns` no longer swallows; `unitCostSnapshot` (non-existent column) removed; probe persisted every classification |
| A2-5 fulfill did not verify the issue consumed the reservation | FIXED | Fulfill checks product/warehouse/net issued qty; probe got 409 "(issued 2, reserved 50)" and 200 on a matching issue |
| A2-6 transfer bin support cannot persist | DEFERRED (explicit) | Non-existent bin columns are no longer written; documented in handoff |
| A2-7 report endpoints without UI / missing columns | FIXED | UI exists (`/consumption/reports/*`); columns added by 0063-0067 |
| #4 `unitCostSnapshot` aborted the issue transaction | FIXED | Column removed; issue creation returns 201 in the probe |
| #5 swallowed error as last transaction statement | FIXED | Fail-loud update; material return, purchase return and adjustment all persist in the probe |
| #6 `fulfilledByIssueId` missing / aborted tx | FIXED | Column no longer referenced; release/fulfill verified. The issue link is not persisted (needs a column - handoff) |
| #7 transfer binId/toBinId columns missing | FIXED | Non-existent updates removed; transfer create/delete verified |
| #11 ambiguous GROUP BY in consumption | FIXED | All 5 groupings return 200 in the probe |
| L1 UTF-8 BOM on edited files | FIXED | BOM stripped from the 4 affected files (commit `3e3e63b`) |
| L6 unused import in material returns | VERIFIED | The merged file no longer imports `pickInventoryClassification`; eslint is clean |

## Tests executed (2026-12-23)

- `npx tsc --noEmit` - PASS (whole project).
- `npx eslint` on every touched file - PASS.
- `npx next build` - PASS.
- Runtime probe (`next start -p 3100`, tenant admin login, Supabase SQL API assertions) -
  55/55 checks PASS, then all QA rows removed (warehouse/bin/inventory/ledger/adjustment/GRN/
  purchase return/inspection/reservation/cost centre/work location counts verified 0) and the
  existing warehouse balance verified unchanged.
- Report page probe: `/consumption` and all four `/consumption/reports/*` pages return 200 for a
  signed-in tenant admin (route rule `/consumption` covers them; no route-permission change needed).

Commits: `7124cdb` (audit fixes + migrations + docs) and `3e3e63b` (BOM strip).

Not executed: Playwright browser E2E (out of scope for this handoff; no browser run was performed,
so none is claimed).

## Known limitations

- Consumption is quantity-based: weighted-average costing (FG-002) is not implemented, so cost
  columns are valued as described above and quantities are line sums across mixed units.
- Reservation fulfillment does not persist the linked issue id (no column; see handoff).
- Stock transfer bin attribution is deferred (no columns; see handoff).
- `postStockEvent` has a latent PostgreSQL idempotency-replay bug (aborted transaction after a
  duplicate key) in the shared `services/stockService.ts`; recommended fix is in the handoff.
