# Master ERP Architecture

Status: living document · Last updated 2026-12-22 · Local project only

## 1. Shape of the system

Medhavya Stock Inventory ERP is a **modular monolith** running as a Next.js 16 App Router application on Vercel, backed by Supabase PostgreSQL and Supabase Storage.

- No microservices, Kubernetes or Kafka. Module boundaries are enforced by directory structure (`app/<module>`, `app/api/<module>`, `lib/*`, `services/*`) so a module can be extracted later if volume justifies it.
- Server code executes in route handlers wrapped by `tenantHandler` (`lib/tenantHandler.ts`), which resolves the tenant, enforces module entitlement and RBAC, applies rate/cost admission and runs write requests inside a transaction.

## 2. Data architecture

| Layer | Location | Purpose |
|---|---|---|
| Platform | `platform` schema | Companies, registry (schema namespace + version), principals, sessions, subscriptions, plans, payments, events |
| Tenant | `erp_tenant_<namespace>` schema per company | All ERP masters and transactions |
| Files | Supabase Storage private bucket | Company-scoped document keys |
| Website content | `platform.site_content`, `site_plans` | Public site and plan content |

Key rules:
- Every tenant query runs on a schema-qualified pool from the tenant context; company id is taken from the session, never from the request body.
- `lib/sql/rewrite.ts` translates the original MySQL-style SQL to PostgreSQL and quotes identifiers using `lib/sql/catalog.json`.
- Tenant schemas are versioned by `tenant_marker.schemaVersion` (currently 23) and additive migrations in `database/tenant/` applied by `scripts/apply-supabase-schema.mjs`.

## 3. Central engines (single implementation per concern)

| Concern | Authoritative implementation |
|---|---|
| Stock posting | `lib/transferPosting.ts` + `stock_ledger`/`inventory` writes inside `withTransaction` (`lib/d1.ts`) |
| Document numbering | `allocateDocumentNumber` over `document_sequences` |
| Approval workflow | `services/approvalService.ts` (`submitForApproval`, `decideApproval`, `getApprovalSteps`) over `approval_requests` / `approval_steps` / `approval_policies` |
| Subscription & module entitlements | `tenantHandler` plan-limit checks + `terms` from the tenant context; project/module gates |
| Project authorization | Project ids derived server-side from warehouses (`app/api/stock-transfers/*`); `projects` master is company-scoped |
| Invoice matching | `lib/supplierInvoiceMatch.ts` (PO rate, GRN accepted, previously invoiced, remaining billable) |
| File management | `lib/storage.ts` (private bucket, company-scoped keys, signed/download routes) |
| Notifications | `notifications` table + `NotificationsBell` / `NotificationBanner` |
| Audit logging | `audit_logs` writes inside the same transaction as the change |
| Report filtering | Module report APIs (`/api/dmr/reports`, `/api/reports`, ...) with server-side filters |

## 4. Single sources of truth

- Product identity: `products`.
- Purchasing rate: the **approved** PO line (`purchase_order_items.rate`), never the product master price.
- Accepted receipt quantity: the **posted** GRN (`grn_items.acceptedQty - returnedQty`).
- Inventory movement: `stock_ledger`; balances: `inventory`.
- Project identity: `projects`.
- Limits and entitlements: subscription terms plus the server-side gates, never the browser.
- Approval decision: the approval engine, never a document's status alone.

## 5. Tenancy and security

- Session cookies are HttpOnly, SameSite=Strict; CSRF via `x-erp-csrf`; origin checked in `proxy.ts`.
- Tenant isolation by schema qualification plus tenant-marker verification.
- RBAC: `requirePermission` / `can` with ADMIN bypass; maker-checker enforced by the approval engine (self-approval blocked).
- Uploads validate magic bytes, extension and size; downloads re-check company ownership of the storage key.
- Rate limits, request-size limits and storage/OCR quotas are applied centrally.

## 6. Deployment and operations

- Hosting: Vercel (Next.js). Database and storage: Supabase. Connection pooling through the Supabase pooler (`DATABASE_URL`).
- Backups: `scripts/local-backup.mjs`, `scripts/backup-restore` pages, platform backup metadata; company closure retention is handled by the platform retention workflow.
- Background processing: OCR workers (`scripts/ocr-worker.mjs`) and notification worker exist as scripts; large DMR imports currently run in-request. Durable job architecture is **not yet implemented**.

## 7. Known gaps (tracked)

- Project-level stock allocation for shared warehouses is not implemented; project stock derives from warehouse ownership.
- In-transit stock is represented by transfer status only; source stock leaves at completion.
- Global search and project-wise dashboards/reports are not implemented.
- The reusable UI design system is partial (`components/ui/form.tsx`, `data-table`, `modal`, `card`, `button`, `page-header`).
- Performance has not been measured; no benchmarks are claimed.
- Module dependency matrix and business-rules documents are pending; `lib/modules.ts` holds the runtime dependency graph.

## 8. Related documents

- `docs/ARCHITECTURE_DECISION_RECORDS.md`
- `docs/MULTI_PROJECT_ARCHITECTURE.md`
- `docs/MULTI_PROJECT_IMPLEMENTATION_REPORT.md`
- `docs/PROJECT_SUBSCRIPTION_ARCHITECTURE.md`
- `docs/APPROVAL_WORKFLOW_BUG_FIX_REPORT.md`
- `docs/GLOBAL_FORM_UI_UX_AUDIT_REPORT.md`
