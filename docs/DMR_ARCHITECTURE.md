# DMR Architecture

## Data model (tenant database)
Defined in database/migrations/0002_companies_dmr.sql, all scoped by companyId:

- dmr_import_batches - one row per imported workbook: fileName, fileSha256 (unique per company), fileSize, status, importMode, operatorName, row counts, createdAt. Re-importing the same file is idempotent/refused.
- dmr_import_rows - staged lines with sheetName, rowNumber, raw JSON, typed staging fields (legacyMrnNo, receiptDateRaw/Parsed, vendorRaw, materialName, qty, rate, amounts, tax components, freight, billAmount, remarkRaw), validationStatus, issueCodes, batchId.
- dmr_import_exceptions - severity, code, message, rowId, resolved, resolution, resolvedBy/At, per batch.
- dmr_mapping_rules - approved alias rules for supplier/product/UOM mapping.
- legacy_receipt_links - links between a source DMR row and canonical receipt lines (historical mode).

## APIs (all under tenantHandler + requirePermission('dmr', ...))
- /api/dmr - paginated register, filters (batchId, status, mrn, vendor, unit, date range, search), summary totals and batch exception counts.
- /api/dmr/rows - read-only register rows.
- /api/dmr/exceptions - list + PATCH resolve (ids, mandatory resolution note).
- /api/dmr/batches - import batch list with exception counts.
- /api/dmr/reconciliation - types mrn, material, vendor, exceptions, summary.
- /api/dmr/reports - types summary, vendor, material, mrn, exceptions, batch.

## Screens
/dmr (Daily Material Register), /dmr/dashboard, /dmr/import (browser preview), /dmr/import-history, /dmr/reconciliation (exception queue), /dmr/exceptions (same queue), /dmr/mapping (MRN/GRN mapping status), /dmr/reports.

## Historical versus live
Historical DMR rows are imported reference data only (HISTORICAL_REGISTER_ONLY). The import never posts stock, valuation or payables; the workbook audit verified zero stock movements after import. Live records come from the ERP receipt workflow (mrn_receipts) and are compared read-only against historical MRN references. MRN means Material Received Note; MIS means Material Issue Slip.

## Security model
Tenant handler resolves the company from the session; every query is scoped by companyId from the authenticated context; platform routes are separate. Original workbooks are kept in private storage; no workbook is ever modified.
