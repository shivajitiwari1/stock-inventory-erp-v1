# Agent 2 — Inventory / Project Operations Progress

**Branch:** `agent2/inventory-ops` (worktree `E:\Demo Website\Stock Inventory Management\stock-erp-agent2`)  
**Base checkpoint:** `369c4fd`  
**Date:** 2026-12-23  
**Scope (owned):** DMR server-side classification/manual DMR hardening, Material Issues, Material Returns, Stock Reservations, Stock Transfers (bin passthrough), Purchase Returns, Quality Inspections (reviewed), Stock Adjustments, project/warehouse validation, classification integration, inventory/consumption reports.

## What changed

### Shared-safe helper (new)
- `lib/inventoryClassification.ts` (new, Agent 2 scope): validates inventory classification refs (project/department/work location/cost centre) against company + cross-entity consistency using existing `lib/classification.ts`; enforces warehouse↔project ownership match (`assertWarehouseProjectMatch`/`resolveEffectiveProjectId`); resolves weighted-average unit cost snapshot (`getWeightedAvgCost`); best-effort persistence of classification columns (`applyInventoryClassificationColumns`, guarded for missing columns).

### Transaction APIs hardened (server-side validation + classification + costing + bin)
- `app/api/stock-issues/route.ts`
  - Added `requirePermission` (view/add).
  - Server-side validation of classification refs (project/department/work location/cost centre).
  - Server-side warehouse ownership + project↔warehouse match; effective project resolved from warehouse when not explicit.
  - Captures weighted-avg unit cost snapshot (`unitCostSnapshot` best-effort) and passes `unitCost` to `postStockEvent`.
  - Passes `projectId` and `binId` to `postStockEvent` (bin works when warehouse bin tracking enabled; stockService already validates bin).
  - Best-effort update of classification/cost/bin columns on `stock_issues` (guarded for missing schema columns).
  - GET supports `projectId` filter and requires permission.
- `app/api/material-returns/route.ts`
  - Validates classification; inherits project from linked issue when not explicitly provided.
  - Validates warehouse/project ownership per line.
  - Passes `projectId`, `binId`, and weighted-avg `unitCost` to `postStockEvent`.
  - Best-effort classification column update on `material_returns`.
- `app/api/stock-adjustments/route.ts`
  - Validates classification and warehouse/project ownership.
  - Passes `projectId`, `binId`, weighted-avg `unitCost` to `postStockEvent`.
  - Best-effort classification column update on `stock_adjustments`.
- `app/api/purchase-returns/route.ts`
  - Validates classification; inherits project from linked GRN when available.
  - Validates warehouse/project ownership per line.
  - Passes `projectId`, `binId`, and cost (`rate` or weighted-avg fallback) to `postStockEvent`.
  - Best-effort classification column update on `purchase_returns`.
- `app/api/reservations/route.ts`
  - Validates classification and warehouse/project ownership.
  - Passes `projectId` and `binId` to `postStockEvent` for reserve (AVAILABLE→RESERVED) postings.
  - Best-effort classification/project column update on `stock_reservations`.
- `app/api/reservations/[id]/route.ts`
  - Added `fulfill` action (safe, no double-count): requires existing company stock issue (`issueId`), decrements RESERVED only (no AVAILABLE increment) and marks reservation `FULFILLED`. Idempotent via `postStockEvent` scope keys. Release/cancel behavior preserved (RESERVED down, AVAILABLE up).
  - Expiry guard: cannot fulfill an expired reservation.
  - Best-effort stores `fulfilledByIssueId` when column exists.

### Stock transfer bin passthrough (safe enhancement)
- `lib/transferPosting.ts`: added optional `binId`/`toBinId` to transfer posting refs and passed through to `postStockEvent` for dispatch/receipt/reversal/legacy apply.
- `app/api/stock-transfers/[id]/route.ts`: accepts/passes `binId`/`toBinId` for dispatch/receipt/reversal/complete paths (best-effort, defaults to existing/null).
- `app/api/stock-transfers/route.ts`: best-effort persistence of `binId`/`toBinId` on create.

### DMR manual entry server-side classification
- `app/api/dmr/entries/route.ts` (POST): validates department/work location/cost centre/project refs server-side via shared classification validator; best-effort persists classification columns on `dmr_entries` after insert.
- `app/api/dmr/entries/[id]/route.ts` (PUT): same validation + best-effort persistence on edit.

### Reports (real transaction data, company-scoped, new endpoints)
- `app/api/reports/department-consumption/route.ts` (new): net material consumption (MIS issues minus MRTN returns) valued at posting-time `stock_ledger.unitCost`; groups by department when classification columns exist, with safe fallback when migration not yet applied.
- `app/api/reports/location-consumption/route.ts` (new): same basis, grouped by work location.
- `app/api/reports/cost-centre-budget-vs-actual/route.ts` (new): budget from `cost_centres.budgetAmount` vs actual net material consumption (ledger, posting-time cost). Variance = budget - actual.
- `app/api/reports/project-cost-summary/route.ts` (new): actual material cost (ledger MIS/MRTN, posting-time cost) + committed open PO value (best-effort) + budget/variance/exposure.
- **Did NOT modify** `app/api/reports/route.ts` (shared; coordinator flagged company-scope risk).

## Files changed / added
- Added: `lib/inventoryClassification.ts`
- Added: `app/api/reports/department-consumption/route.ts`
- Added: `app/api/reports/location-consumption/route.ts`
- Added: `app/api/reports/cost-centre-budget-vs-actual/route.ts`
- Added: `app/api/reports/project-cost-summary/route.ts`
- Added: `docs/AGENT_2_INVENTORY_PROJECT_PROGRESS.md`
- Modified: `app/api/stock-issues/route.ts`
- Modified: `app/api/material-returns/route.ts`
- Modified: `app/api/stock-adjustments/route.ts`
- Modified: `app/api/purchase-returns/route.ts`
- Modified: `app/api/reservations/route.ts`
- Modified: `app/api/reservations/[id]/route.ts`
- Modified: `app/api/stock-transfers/route.ts`
- Modified: `app/api/stock-transfers/[id]/route.ts`
- Modified: `lib/transferPosting.ts`
- Modified: `app/api/dmr/entries/route.ts`
- Modified: `app/api/dmr/entries/[id]/route.ts`

## Required migrations (for Agent 1) — DO NOT APPLY HERE

Agent 2 did **not** create migration files (reserved range 0070-0079 / Agent 1 ownership). Runtime code is guarded (`applyInventoryClassificationColumns` / try-catch) so it keeps working before migration; classification reporting/grouping becomes fully accurate after columns exist.

```sql
-- 007x_agent2_inventory_classification_and_snapshots.sql (suggested)

-- Stock issues: classification + cost/bin snapshot
ALTER TABLE stock_issues ADD COLUMN IF NOT EXISTS projectId TEXT;
ALTER TABLE stock_issues ADD COLUMN IF NOT EXISTS departmentId TEXT;
ALTER TABLE stock_issues ADD COLUMN IF NOT EXISTS workLocationId TEXT;
ALTER TABLE stock_issues ADD COLUMN IF NOT EXISTS costCentreId TEXT;
ALTER TABLE stock_issues ADD COLUMN IF NOT EXISTS binId TEXT;
ALTER TABLE stock_issues ADD COLUMN IF NOT EXISTS unitCostSnapshot NUMERIC(18,4);
CREATE INDEX IF NOT EXISTS idx_stock_issues_project ON stock_issues(companyId, projectId);
CREATE INDEX IF NOT EXISTS idx_stock_issues_department ON stock_issues(companyId, departmentId);
CREATE INDEX IF NOT EXISTS idx_stock_issues_work_location ON stock_issues(companyId, workLocationId);
CREATE INDEX IF NOT EXISTS idx_stock_issues_cost_centre ON stock_issues(companyId, costCentreId);

-- Material returns: classification + project
ALTER TABLE material_returns ADD COLUMN IF NOT EXISTS projectId TEXT;
ALTER TABLE material_returns ADD COLUMN IF NOT EXISTS departmentId TEXT;
ALTER TABLE material_returns ADD COLUMN IF NOT EXISTS workLocationId TEXT;
ALTER TABLE material_returns ADD COLUMN IF NOT EXISTS costCentreId TEXT;
CREATE INDEX IF NOT EXISTS idx_material_returns_project ON material_returns(companyId, projectId);

-- Stock adjustments: classification + project
ALTER TABLE stock_adjustments ADD COLUMN IF NOT EXISTS projectId TEXT;
ALTER TABLE stock_adjustments ADD COLUMN IF NOT EXISTS departmentId TEXT;
ALTER TABLE stock_adjustments ADD COLUMN IF NOT EXISTS workLocationId TEXT;
ALTER TABLE stock_adjustments ADD COLUMN IF NOT EXISTS costCentreId TEXT;
CREATE INDEX IF NOT EXISTS idx_stock_adjustments_project ON stock_adjustments(companyId, projectId);

-- Purchase returns: classification + project
ALTER TABLE purchase_returns ADD COLUMN IF NOT EXISTS projectId TEXT;
ALTER TABLE purchase_returns ADD COLUMN IF NOT EXISTS departmentId TEXT;
ALTER TABLE purchase_returns ADD COLUMN IF NOT EXISTS workLocationId TEXT;
ALTER TABLE purchase_returns ADD COLUMN IF NOT EXISTS costCentreId TEXT;
CREATE INDEX IF NOT EXISTS idx_purchase_returns_project ON purchase_returns(companyId, projectId);

-- Reservations: classification + fulfillment linkage
ALTER TABLE stock_reservations ADD COLUMN IF NOT EXISTS projectId TEXT;
ALTER TABLE stock_reservations ADD COLUMN IF NOT EXISTS departmentId TEXT;
ALTER TABLE stock_reservations ADD COLUMN IF NOT EXISTS workLocationId TEXT;
ALTER TABLE stock_reservations ADD COLUMN IF NOT EXISTS costCentreId TEXT;
ALTER TABLE stock_reservations ADD COLUMN IF NOT EXISTS fulfilledByIssueId TEXT;
CREATE INDEX IF NOT EXISTS idx_stock_reservations_project ON stock_reservations(companyId, projectId);

-- Quality inspections: classification/project context (for disposition/reporting)
ALTER TABLE quality_inspections ADD COLUMN IF NOT EXISTS projectId TEXT;
ALTER TABLE quality_inspections ADD COLUMN IF NOT EXISTS departmentId TEXT;
ALTER TABLE quality_inspections ADD COLUMN IF NOT EXISTS workLocationId TEXT;
ALTER TABLE quality_inspections ADD COLUMN IF NOT EXISTS costCentreId TEXT;

-- Stock transfers: bin selection (source/destination)
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS binId TEXT;
ALTER TABLE stock_transfers ADD COLUMN IF NOT EXISTS toBinId TEXT;

-- DMR entries: classification dimensions (manual + reporting)
ALTER TABLE dmr_entries ADD COLUMN IF NOT EXISTS departmentId TEXT;
ALTER TABLE dmr_entries ADD COLUMN IF NOT EXISTS workLocationId TEXT;
ALTER TABLE dmr_entries ADD COLUMN IF NOT EXISTS costCentreId TEXT;
CREATE INDEX IF NOT EXISTS idx_dmr_entries_department ON dmr_entries(companyId, departmentId);
CREATE INDEX IF NOT EXISTS idx_dmr_entries_work_location ON dmr_entries(companyId, workLocationId);
CREATE INDEX IF NOT EXISTS idx_dmr_entries_cost_centre ON dmr_entries(companyId, costCentreId);

-- Optional (if stock_ledger attribution by classification is desired later):
-- ALTER TABLE stock_ledger ADD COLUMN IF NOT EXISTS departmentId TEXT;
-- ALTER TABLE stock_ledger ADD COLUMN IF NOT EXISTS workLocationId TEXT;
-- ALTER TABLE stock_ledger ADD COLUMN IF NOT EXISTS costCentreId TEXT;
```

**Mirror note:** Agent 1 must mirror required schema changes into `database/postgres/tenant.sql` (Agent 2 did not touch it).

## Contract / behavior assumptions
- `postStockEvent` remains the only stock posting path (no direct inventory/ledger writes added).
- Issue/return/adjustment/purchase-return postings now pass `projectId` and (where available) weighted-avg `unitCost` into ledger; this makes actual consumption cost traceable at posting time.
- Reservation fulfillment (`action: "fulfill"`, requires `issueId`) decrements RESERVED only. It **does not** decrement AVAILABLE to avoid double-counting (the linked MIS is responsible for AVAILABLE decrement).
- Stock transfer bin fields are optional and only meaningful when warehouse bin tracking is enabled (`postStockEvent` enforces bin validity/default unallocated bin).
- DMR manual classification is validated server-side; persistence is best-effort until migration adds columns.
- Reports use real ledger/PO/budget data; no placeholder totals. Classification-grouped reports fall back safely before migration.

## Gates / tests run

| Command | Result | Notes |
|---|---|---|
| `npx tsc --noEmit` | PASS | clean |
| `npm run build` (`--webpack` fallback used; Turbopack failed on worktree `node_modules` junction pointing outside fs root) | PASS | compiled successfully; routes generated |
| `npx eslint` on changed files | PASS | clean after fixing 2 lint errors + 3 unused warnings |

## Not run / blocked (do not mark as passed)
- DB migrations not applied (no local Postgres/docker; `.env` points to Supabase production - not touched).
- Runtime API/Playwright/DB integration tests not executed against isolated DB.
- No Vercel deploy / no git push.

## Remaining gaps / handoff notes (for Agent 1 / integration)
- **Migration needed** for classification columns listed above; after migration, re-run build and smoke test.
- **QI disposition**: QI still records inspection rows only (no stock reposting). A disposition workflow (quarantine/reject return) needs product decision + schema; do not double-post because GRN already posted.
- **Material returns / purchase returns / adjustments lifecycle endpoints**: no `[id]` cancel/reversal endpoints added (would require careful reversal posting design). Current creates are idempotent and validated.
- **DMR import (Excel) classification**: historical import path (`app/api/dmr/import`) was not refactored for dept/work-location/cost-centre dimensions; manual DMR entry path is hardened.
- **UI**: backend accepts/persists classification/bin fields; UI forms for issues/returns/adjustments/reservations may still need explicit bin/classification controls (dependent dropdowns) where not already present.
- **Existing report route security**: `app/api/reports/route.ts` was left untouched per coordinator warning (potential company-scope issue) — Agent 1 to review separately.
- **Cost basis**: weighted-avg cost uses `inventory.unitCost`/product cost fallback where available; if no cost columns exist, ledger `unitCost` may be null and cost reports will show 0 until costing source is populated by receipt/GRN posting logic (Agent 1 finance/procurement side).
- **Reservation expiry**: opportunistic guard added on fulfill; no scheduled expiry job (needs scheduler/cron decision).
