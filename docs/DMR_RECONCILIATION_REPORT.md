# DMR Reconciliation Report

## Capabilities
- /api/dmr/reconciliation?type=mrn compares each historical MRN reference with live mrn_receipts by document number and company.
- type=material compares DMR material quantities with stock ledger GRN/MIS movements and current inventory.
- type=vendor and type=summary aggregate the same source rows.
- type=exceptions exposes staged validation exceptions.

## Rules
- Every query is scoped to the authenticated company.
- Original imported values are never updated by reconciliation; it is a read-only comparison.
- MRN (Material Received Note) is never confused with MIS (Material Issue Slip).
- Cross-company linking is prevented by company filters on both sides of each join.

## Known gaps
- GRN document linkage is unavailable (no grn_receipts table in the current tenant schema), so GRN status is shown as NOT LINKED.
- No persisted reconciliation decision ledger yet; decisions are not stored separately from imported values.
- Matching suggestions and human verification workflow are not implemented.
