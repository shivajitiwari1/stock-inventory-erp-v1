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
