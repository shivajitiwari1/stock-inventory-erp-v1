# DMR Test Report

Date: 2026-12-21
Project: stock-inventory-erp-v1
Status: PARTIAL - reconciliation verified, full workbook import pending

## Verified

- All reconciliation types (mrn, material, vendor, exceptions, summary) return 200 with proper empty states.
- GRN linkage resolved directly from `grn_receipts.mrnNo` (GRN-00001 linked for MRN-00001) even when no live MRN receipt row exists.
- Unmatched legacy MRNs remain visible for manual reconciliation.
- Imported historical rows do not alter live inventory (total unchanged).

## Not executed

Real Excel workbook upload, multi-sheet import, column/material/supplier mapping UI, duplicate detection on import, exception resolution UI, exports, 1,889-row acceptance scenario.
