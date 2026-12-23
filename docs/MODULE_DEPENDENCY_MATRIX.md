# Module Dependency Matrix

**Project:** Medhavya Stock Inventory ERP SaaS  
**Date:** 2026-12-23  
**Architecture:** Modular monolith, schema-per-company multi-tenancy

---

## Module Dependencies

| Module | Depends On | Provides To | API Routes | UI Routes | Status |
|--------|-----------|-------------|------------|-----------|--------|
| dashboard | - | - | `/api/dashboard` | `/dashboard` | Implemented |
| masters | - | warehouses, inventory, suppliers, products | `/api/masters/*`, `/api/products`, `/api/warehouses`, `/api/suppliers` | `/products`, `/warehouses`, `/suppliers`, `/uoms`, `/projects`, `/departments` | Implemented |
| warehouses | masters | inventory, transfers | `/api/warehouses` | `/warehouses` | Implemented |
| inventory | warehouses | - | `/api/inventory`, `/api/stock-ledger`, `/api/stock-movements` | `/inventory`, `/stock-management`, `/stock-valuation` | Implemented |
| suppliers | masters | po, rfq | `/api/suppliers` | `/suppliers` | Implemented |
| mreq | inventory, approvals | pr | `/api/mreq` | `/mreq` | Implemented |
| pr | masters, approvals | rfq | `/api/pr` | `/pr` | Implemented |
| rfq | pr, suppliers | po, quotations | `/api/rfqs` | `/rfq`, `/quotation-comparison` | Implemented |
| po | suppliers, approvals, rfq | grn | `/api/po` | `/po` | Implemented |
| grn | inventory, po, approvals | mrn, supplier-invoices | `/api/grn` | `/grn` | Implemented |
| mrn | grn | - | `/api/mrn` | `/mrn` | Implemented |
| gate-entry | po | - | `/api/gate-entries` | `/gate-entry` | Implemented |
| quality | grn | - | `/api/quality-inspections` | `/quality-inspection` | Implemented |
| mis | inventory | - | `/api/stock-issues` | `/stock-issues` | Implemented |
| mrtn | mis | - | `/api/material-returns` | `/material-return` | Implemented |
| transfers | inventory | - | `/api/stock-transfers` | `/stock-transfers` | Implemented |
| adjustments | inventory, approvals | - | `/api/stock-adjustments` | `/stock-adjustment` | Implemented |
| counts | adjustments | - | `/api/stock-counts` | `/physical-verification` | Implemented |
| purchase-returns | grn | - | `/api/purchase-returns` | `/purchase-return` | Implemented |
| invoices | grn | - | `/api/supplier-invoices` | `/supplier-invoices` | Implemented |
| dmr | grn | - | `/api/dmr` | `/dmr` | Implemented |
| ocr | mrn | - | `/api/ocr` | `/ocr` | Implemented |
| reservations | stock-issues | - | `/api/reservations` | `/reservations` | Implemented |
| reports | inventory | - | `/api/reports` | `/reports`, `/purchase-reports`, `/stock-valuation`, `/supplier-reports`, `/project-consumption`, `/gst-freight-reports` | Implemented |
| approvals | - | all modules | `/api/approvals` | `/approvals`, `/pending-approvals`, `/approval-history`, `/approval-config` | Implemented |
| notifications | - | - | `/api/notifications` | `/notifications` | Implemented |
| audit-logs | - | - | `/api/audit-logs` | `/audit-logs` | Implemented |
| users | - | - | `/api/users`, `/api/roles` | `/users`, `/admin/roles` | Implemented |
| settings | - | - | `/api/admin/sequences`, `/api/admin/*` | `/company-settings`, `/admin/masters`, `/admin/sequences`, `/backup-restore`, `/uoms`, `/projects`, `/departments` | Implemented |
| backup | - | - | `/api/company/export` | `/backup-restore` | Implemented |
| support | - | - | `/api/support/tickets` | `/company-support` | Implemented |

---

## Centralized Business Engines

| Engine | Location | Modules Served |
|--------|----------|----------------|
| Stock posting | `services/stockService.ts` (`postStockEvent`) | grn, mis, mrtn, transfers, adjustments, reservations |
| Document numbering | `services/sequenceService.ts` (`allocateDocumentNumber`) | po, grn, mrn, mreq, pr, rfq, si, rsv |
| Approval workflows | `services/approvalService.ts` | mreq, pr, po, grn, adjustments, invoices |
| Audit logging | `lib/controlDb.ts` (`audit()`) | All modules |
| File management | `lib/storage.ts` | grn, mrn, documents, gate-entry, ocr |
| Notifications | `lib/mail.ts`, `services/ocrService.ts` | All modules |
| Report filtering | `lib/dashboard.ts`, `app/api/reports/route.ts` | All report modules |

---

## Cross-Cutting Concerns

| Concern | Implementation | Enforcement |
|---------|---------------|-------------|
| Tenant isolation | `lib/tenantHandler.ts`, `lib/session.ts` | Company-scoped SQL on every query |
| RBAC | `lib/rbac.ts` (`can()`, `requirePermission()`) | Page + action level |
| Module entitlements | `lib/modules.ts` (`effective()`) | Dependency-aware module enablement |
| Cost protection | `lib/costProtection.ts` | Rate limits, bounded semaphores, degradation |
| CSRF protection | `lib/session.ts` (`safeRequest()`, `csrf()`) | Double-submit token header |
| Document attachments | `app/api/documents/route.ts` | Entity-specific RBAC, company-scoped |
| Global search | `app/api/search/route.ts` | Permission-aware, company-scoped |
