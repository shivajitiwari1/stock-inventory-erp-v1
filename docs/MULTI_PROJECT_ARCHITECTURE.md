# Multi-Project Architecture - Audit and Module Matrix

Date: 2026-12-22 · localhost only · No deploy/push

## 1. Findings from the existing schema

- `projectId` existed only on `warehouses` (added during this work) and the new project-management tables. Operational documents store a free-text `projectSite` (`purchase_orders`, `grn_receipts`, `mreq_requests`, `purchase_requisitions`, `gate_entries`, `reservations`, `supply_receipts`), not a project reference.
- `stock_transfers` had no project, workflow, unit, reason or remarks columns, and the create form let a user post a transfer directly as `COMPLETED` (stock bypass).
- Inventory is keyed by product + warehouse only; there is no project-level stock allocation. Project stock is therefore derived from warehouse ownership.
- Warehouses had no project association before `0030`, so every project/warehouse selector in the ERP was effectively missing.

## 2. Implemented in this phase

- `0030_project_management.sql`: project master extensions, `warehouses.projectId/shared`, `project_requests`, `project_billing`.
- `0031_stock_transfer_projects.sql`: `stock_transfers.fromProjectId/toProjectId/transferType/unit/receivedQty/expectedReceiptDate/reason/remarks/requestedBy/approvedBy/dispatchedAt/receivedAt` and indexes.
- Stock Transfer API:
  - Project allocation is derived server-side from the selected warehouses (never trusted from the client).
  - Cross-company warehouses are rejected.
  - New transfers always start as `DRAFT`; the status cannot be set by the caller.
  - The update route enforces `DRAFT → SUBMITTED → APPROVED → DISPATCHED/IN_TRANSIT → RECEIVED → COMPLETED` (plus reject/cancel) with `approve`/`post` permission checks.
- Stock Transfer UI: From/To Project selectors that filter warehouses (project warehouses + shared central warehouses), project reset when a warehouse is chosen, transfer type, transfer date, expected receipt date, unit of measurement, reason and remarks; the editable Status field was removed.

## 3. Module matrix

Legend: S = project selection · I = inheritance · D = display · F = filtering · A = backend authorization · T = functional test

| Module | S | I | D | F | A | T |
|---|---|---|---|---|---|---|
| Stock Transfers | Yes | n/a | Partial (form) | Warehouse by project | Yes (company + warehouse) | Build only |
| Warehouses master | Yes (schema) | n/a | n/a | n/a | Existing RBAC | No |
| Projects master | Existing page | n/a | Yes | n/a | plan limit | No |
| Supplier Invoices | No | GRN-derived | No | No | Company + GRN/PO match | Yes (matching) |
| GRN / MRN | No | From PO | No | No | Company | Existing |
| Purchase Orders | No (`projectSite` text) | n/a | No | No | Company | Existing |
| MREQ / PR / RFQ / Quotations | No | No | No | No | Company | Existing |
| Gate Entry | No | From PO (text) | No | No | Company | Existing |
| DMR Register / Import | No | n/a | No | No | Company | Yes (import) |
| Stock Balance / Ledger | No | n/a | No | No | Company | Existing |
| Physical Verification / Adjustments | No | n/a | No | No | Company | Existing |
| Material Issues / Returns / Consumption | No | No | No | No | Company | Existing |
| Supplier Delivery Receipts | No (`projectSite` text) | n/a | No | No | Company | Existing |
| Approvals | Project not shown | No | No | No | Maker-checker + SI match gate | Yes (SI/PO) |
| Reports / MIS | No | n/a | No | No | Company | Existing |
| Dashboards | No | n/a | No | No | Company | Existing |

## 4. Remaining work (not claimed complete)

1. Global project selector in the workspace header with a persisted, server-validated project context.
2. A real project reference (`projectId`) on operational document tables with controlled reconciliation of `projectSite` history.
3. Project-level stock allocations for shared warehouses (or an enforced one-project-per-warehouse model) so project totals reconcile with company totals.
4. In-transit stock accounting: source stock leaves at dispatch and lands at receipt through the stock engine (current model posts atomically at completion).
3. Project selectors/inheritance in every module listed above.
5. Project-wise dashboards, reports and Excel/PDF exports.
6. Project/warehouse user permissions and approval routing.
7. Browser regression suite with synthetic multi-project data and the remaining documentation
   (`PROJECT_MODULE_MAPPING.md`, `STOCK_TRANSFER_IMPLEMENTATION_REPORT.md`,
   `PROJECT_DATA_RECONCILIATION_REPORT.md`, `MULTI_PROJECT_SECURITY_TEST_REPORT.md`,
   `MULTI_PROJECT_REGRESSION_REPORT.md`).
