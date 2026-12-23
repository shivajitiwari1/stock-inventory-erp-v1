# Stock Transfer Implementation Report

Date: 2026-12-23 · Local only · Build verified (`npx next build`)

## 1. Form fields implemented

| Field | Source |
|---|---|
| Transfer Type | `stock_transfers.transferType` (INTERNAL, PROJECT_TO_PROJECT, CENTRAL_TO_PROJECT, PROJECT_TO_CENTRAL) |
| From Project / To Project | Selectors that filter warehouses; stored as `fromProjectId` / `toProjectId` derived from the warehouses server-side |
| From Warehouse / To Warehouse | `fromWarehouseId` / `toWarehouseId` |
| Product | Only products with available stock in the source warehouse |
| Unit of Measurement | `stock_transfers.unit` (from the product) |
| Available Source Stock | Inventory lookup for the source warehouse |
| Transfer Quantity | `quantity` - must be positive and cannot exceed available stock |
| Transfer Date | `date` |
| Expected Receipt Date | `expectedReceiptDate` |
| Transfer Reason / Remarks | `reason` / `remarks` |
| Supporting Documents | Not implemented yet |

## 2. Supported scenarios

- Warehouse-to-warehouse within one project (both warehouses share a project).
- Project-to-project within the same company (different `projectId` values).
- Central-to-project and project-to-central (a central warehouse has no project).
- Shared central warehouses appear for every project selection (`warehouses.shared = 1`).
- Cross-company transfers are rejected: both warehouses must belong to the caller's company.

## 3. Validation and security

- Project ids are never taken from the client: they are derived from the selected warehouses inside the transaction.
- Source and destination must differ; quantity must be positive.
- The editable Status was removed from the form. New transfers are always `DRAFT`.
- The update API enforces the workflow: `DRAFT → SUBMITTED → APPROVED → DISPATCHED/IN_TRANSIT → RECEIVED → COMPLETED`, plus reject/cancel from the allowed states. `approve` and `post` permissions are required for later stages.
- The source stock is checked in the UI; server-side stock checks happen in the stock posting engine at completion.

## 4. History

The list shows Transfer ID, Source Project, Destination Project, From/To Warehouse, Product, Quantity, Status and Date, and has a server-side project filter (`GET /api/stock-transfers?projectId=`).

## 5. Known gaps

- In-transit stock: stock still posts atomically at completion. DISPATCHED / IN_TRANSIT track the document state and `quantity - receivedQty` is exposed as pending receipt, but the source balance is not reduced at dispatch.
- Partial receipt is not posted line by line; `receivedQty` is set on receipt.
- Reversal is limited to the existing delete/reverse path for completed transfers.
- Supporting documents in the transfer form.
- Transfer PDF/Excel exports with project names.
