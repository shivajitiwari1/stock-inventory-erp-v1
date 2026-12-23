# Project Module Mapping

Legend: ✔ = implemented and server-enforced · ◐ = partial · ✘ = not implemented
"Auth" means project authorization (company RBAC is separate and already in place).

| Module | Project select | Project inherit | Project display | Project filter | DB association | Auth | Status |
|---|---|---|---|---|---|---|---|
| Material Requisition | ✘ (API only) | n/a | ✘ | ✘ | ✔ `mreq_requests.projectId` | ✔ company check | ◐ |
| Purchase Requisition | ✘ (API only) | n/a | ✘ | ✘ | ✔ `purchase_requisitions.projectId` | ✔ company check | ◐ |
| Purchase Orders | ✘ (API only) | ✘ | ✘ | ✘ | ✔ `purchase_orders.projectId` | ✔ company check | ◐ |
| Gate Entry | ✘ | ✔ from PO | ✘ | ✘ | ✔ `gate_entries.projectId` | ✔ company check | ◐ |
| GRN / MRN | ✘ | ✔ from PO | ✘ | ✘ | ✔ `grn_receipts.projectId` | ✔ company check | ◐ |
| Supplier Invoices | ✔ (project filter) | ✔ from GRN | ✔ list column | ✔ server-side | ✔ `supplier_invoices.projectId` | ✔ company + PO/GRN match | ◐ |
| Stock Transfers | ✔ form | ✔ from warehouses | ✔ history columns | ✔ server-side | ✔ `fromProjectId` / `toProjectId` | ✔ company + warehouse | ◐ |
| Stock Issues | ✘ | ✔ from warehouse | ✘ | ✘ | ✔ `stock_issues.projectId` | ✔ company check | ◐ |
| Reservations | ✘ | ✔ from warehouse | ✘ | ✘ | ✔ `stock_reservations.projectId` | ✔ company check | ◐ |
| Supply Receipts | ✘ | n/a | ✘ | ✘ | ✔ column added | existing | ✘ |
| Warehouses | ✔ (mandatory, auto-select single) | n/a | ✔ project column | ✔ project/type/status filters | ✔ `warehouses.projectId` / `shared` | ✔ company + project ownership | ✔ |
| Warehouse Locations / Bins | ✔ (from warehouse) | ✔ from warehouse | ✔ dependent dropdowns | ✔ via warehouse | ✔ `warehouse_locations`, `bins.locationId`, `bin_stock` | ✔ company + warehouse relation checks | ◐ (bin selectors in transaction forms pending) |
| Projects / My Projects | ✔ request flow | n/a | ✔ page | n/a | ✔ `projects` + `project_requests` | ✔ company-scoped | ✔ |
| Project Management (Super Admin) | ✔ company selector | n/a | ✔ page | n/a | ✔ tenant schema of the company | ✔ platform session | ✔ |
| Stock Balance / Ledger | ✘ | n/a | ✘ | ✘ | ✘ (warehouse only) | existing RBAC | ✘ |
| Inventory / Warehouse mgmt | ✘ | n/a | ✘ | ✘ | ✔ warehouse → project | existing RBAC | ◐ |
| DMR Register / Import / Reconciliation | ✘ | n/a | ✘ | ✘ | ✘ | existing RBAC | ✘ |
| Quality Inspection | ✘ | ✔ from GRN | ✘ | ✘ | ✘ | ✔ approval engine | ◐ |
| Material Returns / Consumption | ✘ | ✘ | ✘ | ✘ | ✘ | existing RBAC | ✘ |
| Physical Verification / Adjustments | ✘ | n/a | ✘ | ✘ | ✘ | existing RBAC | ✘ |
| Purchase Returns | ✘ | ✔ from GRN (API) | ✘ | ✘ | ✘ | existing RBAC | ✘ |
| Approvals | n/a | n/a | ✘ (project not shown) | ✘ | n/a | ✔ maker-checker + SI match | ◐ |
| Dashboards | ✔ metrics API | n/a | ✘ page | ✔ API | n/a | ✔ company scope | ◐ |
| Reports / MIS / exports | ✘ | n/a | ✘ | ✘ | n/a | existing RBAC | ✘ |
| Users / Roles / Approval config | ✘ | n/a | ✘ | ✘ | ✘ | existing RBAC | ✘ |
| Notifications | n/a | n/a | ✘ | ✘ | n/a | company-scoped | ◐ |
| Global search | n/a | n/a | n/a | n/a | reads existing tables | ✔ per-page permission | ✔ |

## Notes

- Project references exist at the database level (migrations `0032`, `0033`) but most listing APIs do not filter on them yet.
- No module displays an internal project id; where the name is unknown the UI shows "Central / unassigned".
- Stock is still warehouse-keyed; project stock is derived from warehouse ownership until a shared-warehouse allocation model is decided (`ADR-0011`).
- In-transit stock is represented by transfer status only (`ADR-0007`).
- Project/warehouse-scoped user permissions are not implemented.
