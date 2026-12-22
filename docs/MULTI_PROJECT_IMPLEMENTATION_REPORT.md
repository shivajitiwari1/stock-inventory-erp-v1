# Multi-Project Implementation Report

Date: 2026-12-22 · Environment: localhost only · No deploy or push
Checkpoints: `fb4fa88` (before this phase), plus the project-subscription checkpoint `3197963`.

## 1. Root causes found

- Project attribution existed only on `warehouses` (added in this work). Operational tables (`purchase_orders`, `grn_receipts`, `mreq_requests`, `purchase_requisitions`, `gate_entries`, `reservations`, `supply_receipts`) store a free-text `projectSite`, not a project reference, so no module could reliably filter or inherit by project.
- `stock_transfers` had no project, workflow, unit or reason columns, and the create form exposed an editable Status including `COMPLETED`, so a user could post stock without any approval or receipt step.
- Inventory is keyed by product + warehouse only; there is no project-level allocation for shared warehouses.
- No global project context existed in the workspace header.

## 2. Implemented

- Tenant migrations `0030_project_management.sql` and `0031_stock_transfer_projects.sql`, applied to all tenant schemas and added to the tenant template.
- Global Project Selector in the workspace header (`components/ProjectContext.tsx`, `components/ProjectSelector.tsx`): All Authorized Projects / Central / individual projects, persisted in local storage, auto-selected when the company has exactly one project. It is a filter context only.
- Stock Transfer:
  - Project selectors for source and destination that filter the warehouse lists (project warehouses + shared central warehouses).
  - Fields: Transfer Type, From/To Project, From/To Warehouse, Product (source-stock filtered), UoM, Available Source Stock, Transfer Quantity, Transfer Date, Expected Receipt Date, Reason, Remarks.
  - The editable Status field was removed; new transfers are always `DRAFT`.
  - API derives project ids from the warehouses server-side, rejects cross-company warehouses, and enforces the workflow `DRAFT → SUBMITTED → APPROVED → DISPATCHED/IN_TRANSIT → RECEIVED → COMPLETED` (plus reject/cancel) with `approve`/`post` permission checks.
  - Transfer history shows Source Project and Destination Project columns.
- Supplier Invoice matching (previous phase): company-scoped PO/GRN resolution, previously-invoiced deduction, PO rate from the PO line, approval gate, audited price-variance approval.

## 3. Module matrix

Status values: Implemented / Partial / Pending. "Backend auth" means project authorization, not the existing company RBAC.

| Module | Project selection | Warehouse selection | Project inheritance | Project visibility | Project filtering | DB association | Backend authorization | Functional testing | Security testing | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| Stock Transfers | Implemented | Implemented (project-filtered) | n/a | Implemented (history) | Partial (warehouse by project) | Implemented (0031) | Implemented (company + warehouse) | Build only | Pending | Partial |
| Warehouses master | Implemented (schema) | n/a | n/a | Pending | Pending | Implemented (0030) | Existing company RBAC | Pending | Pending | Partial |
| Projects master | Existing page | n/a | n/a | Implemented | n/a | Implemented | Plan limit (existing) | Pending | Pending | Partial |
| Supplier Invoices | Pending | Pending | Partial (GRN/PO derived) | Pending | Pending | Pending | Implemented for matching | Browser-tested matching | Pending | Partial |
| GRN / MRN | Pending | Pending | Pending | Pending | Pending | Pending | Existing company RBAC | Pending | Pending | Pending |
| Purchase Orders | Pending | Pending | n/a | Pending | Pending | Pending (`projectSite` text) | Existing | Pending | Pending | Pending |
| Material Requisition | Pending | Pending | Pending | Pending | Pending | Pending | Existing | Pending | Pending | Pending |
| Purchase Requisition | Pending | Pending | Pending | Pending | Pending | Pending | Existing | Pending | Pending | Pending |
| RFQ / Quotations / Comparison | Pending | Pending | Pending | Pending | Pending | Pending | Existing | Pending | Pending | Pending |
| Gate Entry | Pending | Pending | Pending | Pending | Pending | Pending | Existing | Pending | Pending | Pending |
| Quality Inspection | Pending | Pending | Pending | Pending | Pending | Pending | Existing | Pending | Pending | Pending |
| DMR Register / Import / Reconciliation | Pending | n/a | n/a | Pending | Pending | Pending | Existing | Import tested | Pending | Pending |
| Stock Balance / Ledger | Pending | Pending | n/a | Pending | Pending | No project allocation | Existing | Pending | Pending | Pending |
| Material Issues / Returns / Consumption | Pending | Pending | Pending | Pending | Pending | Pending | Existing | Pending | Pending | Pending |
| Physical Verification / Adjustments | Pending | Pending | n/a | Pending | Pending | Pending | Existing | Pending | Pending | Pending |
| Approvals | Pending | Pending | n/a | Pending | Pending | n/a | Maker-checker + SI match gate | Browser-tested (SI/PO) | Pending | Partial |
| Dashboards | Pending | Pending | n/a | Pending | Pending | n/a | Existing | Pending | Pending | Pending |
| Reports & MIS / exports | Pending | Pending | n/a | Pending | Pending | n/a | Existing | Pending | Pending | Pending |
| Users / Roles / Approval config | Pending | Pending | n/a | Pending | Pending | Pending | Existing RBAC | Pending | Pending | Pending |

## 4. Files modified

- `database/tenant/0030_project_management.sql`, `0031_stock_transfer_projects.sql`
- `database/postgres/tenant.sql`, `scripts/apply-supabase-schema.mjs`
- `components/ProjectContext.tsx`, `components/ProjectSelector.tsx`, `components/AppShell.tsx`
- `app/stock-transfers/page.tsx`
- `app/api/stock-transfers/route.ts`, `app/api/stock-transfers/[id]/route.ts`
- `docs/MULTI_PROJECT_ARCHITECTURE.md`, `docs/MULTI_PROJECT_IMPLEMENTATION_REPORT.md`

## 5. Performance

No measurements were taken this phase; no query changes were made beyond the new indexed project columns. Performance work is pending with the module integration.

## 6. Remaining limitations

- No real `projectId` reference on operational documents; `projectSite` history needs a controlled reconciliation.
- No project-level stock allocation for shared warehouses, so project-wise totals can only be derived from warehouse ownership.
- In-transit accounting: stock posts atomically at completion; source stock does not yet leave at dispatch.
- The global selector is not yet consumed by any module.
- Supporting documents in the transfer form are not implemented.
- No browser regression suite or video evidence was produced for this phase; only the production build was run.
- No screenshots are attached.
