# Procurement Test Report

Date: 2026-12-21
Project: stock-inventory-erp-v1
Status: PARTIAL - guards implemented, full E2E not executed

## Implemented guards (code committed)

- PR -> MREQ remaining-quantity check across non-cancelled PRs; MREQ item ownership/product match.
- RFQ -> PR remaining-quantity cap and `prItemId` line linkage.
- Quotation -> PO conversion: company-scoped quotation/supplier/product, per-line remaining quantity cap, duplicate conversion 409, `quotationItemId` linkage.
- GRN: over-receipt rejected at draft creation and posting (row lock); gate entry PO lookup company-scoped.
- Maker-checker self-approval prevention exists in the approval service (previously verified in `tests/integration/rfq-adjustment-flow.mjs`).

## Not executed in this pass

Full MREQ -> PR -> RFQ -> Quotation -> Comparison -> PO -> Approval -> Gate -> QI -> GRN -> MRN -> Invoice browser workflow with maker/checker users, GST/discount validation on documents, PDF output.
