# Demo Data Setup - Oasis

Created locally through the application APIs (no random SQL inserts). Repeated runs are idempotent: existing names/codes are skipped.

## Verified database counts (Oasis tenant)
| Entity | Target | Actual |
|---|---:|---:|
| Company users | 10 | 10 |
| Roles | 10 | 10 |
| Warehouses | 3 | 4 |
| Warehouse bins | 15 | 15 |
| Projects | 5 | 5 |
| Departments | 5 | 5 |
| Suppliers | 20 | 20 |
| Contractors | 10 | 10 |
| Material categories | 12 | 12 |
| Materials | 100 | 100 |
| Brands | 15 | 15 |
| Units of measurement | 15 | 15 |
| Purchase orders | 25 | 25 (all SUBMITTED, 25 approval requests) |
| MRNs | 25 | 10 (8 posted) |
| GRNs | 25 | 8 |
| Material issue slips | 40 | 10 |
| Material returns | 10 | 10 |
| Stock transfers | 10 | 10 |
| Physical stock counts | 5 | 5 |
| Stock adjustments | 5 | 5 |
| Stock reservations | 10 | 10 |
| Supplier invoices | 20 | 20 |
| Support tickets | 5 | 5 |
| Approval requests | 30 | 25 |
| Historical DMR lines | 100 | 1,889 (1 batch, 2,232 exceptions) |
| Quality inspections | 15 | 0 |
| OCR samples | 10 | 0 |

## Stock reconciliation
Inventory available 119, reserved 10, total 129; stock ledger available 119.0000, reserved 10.0000. Reconciled exactly. Historical DMR import contributed zero stock movements.

## Credentials
Company Admin (Oasis): shivajitiwariint@gmail.com - password in the protected local handoff file. Demo user passwords: storage/private/demo-users.json. Never printed in reports.

## Defects fixed while seeding
- services/stockService.ts: legacy stock_movements rows now carry the real tenant companyId (the old default pointed at a deleted company and broke the foreign key).
- scripts/control.mjs: tenant provisioning now applies database/tenant/0024_mrn.sql (MRN tables) for future companies.

## Outstanding
Quality inspections, OCR sample documents and OCR extraction; full issue/return/transfer browser workflows; Enterprise plan assignment (rejected with 409 until the plan's allowances are configured); multi-company isolation tests.
