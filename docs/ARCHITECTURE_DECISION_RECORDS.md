# Architecture Decision Records

Format: ID · Title · Status · Date · Context · Decision · Consequences

---

## ADR-0001 Modular monolith
- **Status:** Accepted · 2026-12-22
- **Context:** Single-client-volume ERP with slowly growing usage; microservices would add operational cost without evidence of need.
- **Decision:** Keep one Next.js application with enforced module boundaries (`app/<module>`, `app/api/<module>`, `lib/*`, `services/*`).
- **Consequences:** Cheap hosting and simple transactions; extraction remains possible because business logic is centralized in `lib`/`services`.

## ADR-0002 Schema-per-tenant on one PostgreSQL database
- **Status:** Accepted (existing) · 2026-12-22
- **Context:** Multi-company SaaS requiring strong isolation without one database per company.
- **Decision:** `platform` schema for control data; one `erp_tenant_<namespace>` schema per company, selected through the session context and verified by `tenant_marker`.
- **Consequences:** Strong isolation with a single connection pool; migrations must be applied to every tenant schema.

## ADR-0003 SQL compatibility layer instead of a full ORM rewrite
- **Status:** Accepted (existing)
- **Context:** The application was written against MySQL-style SQL and moved to PostgreSQL/Supabase.
- **Decision:** Keep application SQL and translate it in `lib/sql/rewrite.ts` using the identifier catalog.
- **Consequences:** Existing call sites stay unchanged; new tables must respect exact camel-case identifier quoting.

## ADR-0004 One centralized stock posting engine
- **Status:** Accepted
- **Context:** GRN, issue, transfer, adjustment and returns all mutate stock.
- **Decision:** All postings go through `lib/transferPosting.ts` inside `withTransaction`; no module writes inventory directly.
- **Consequences:** Consistent ledger and valuation; modules must express movements as engine calls.

## ADR-0005 Central approval engine with maker-checker
- **Status:** Accepted
- **Context:** Multiple modules need multi-level approvals with history.
- **Decision:** `services/approvalService.ts` over `approval_requests`/`approval_steps`/`approval_policies`; self-approval is rejected; rejection reason mandatory; supplier invoices are additionally gated by 3-way matching.
- **Consequences:** Modules integrate by submitting requests and deciding through the engine; the default step is ADMIN when no policy exists.

## ADR-0006 Project model
- **Status:** Accepted; reconciliation pending
- **Context:** Operational tables carried free-text `projectSite`; no project references existed.
- **Decision:** Projects are tenant master data; warehouses carry `projectId`; project attribution for stock transfers derives from warehouses server-side. Legacy `projectSite` values are preserved and not reassigned arbitrarily.
- **Consequences:** Project filtering works only where a real reference exists; a controlled reconciliation is required for historical rows.

## ADR-0007 Stock transfer workflow and in-transit stock
- **Status:** Partially implemented
- **Context:** Transfers could be created directly as COMPLETED, bypassing approval.
- **Decision:** Enforce `DRAFT → SUBMITTED → APPROVED → DISPATCHED/IN_TRANSIT → RECEIVED → COMPLETED` with permission checks; stock posts atomically at completion for now.
- **Consequences:** No bypass remains, but source stock does not leave at dispatch yet. Full in-transit accounting needs a dedicated in-transit holding bucket in the stock engine (open).

## ADR-0008 Private document storage
- **Status:** Accepted
- **Decision:** Supabase Storage private bucket with company-scoped keys; downloads go through `/api/files` with ownership checks.
- **Consequences:** No public URLs; every new document type must be registered in `DOCUMENT_TYPES`.

## ADR-0009 Server-side entitlements
- **Status:** Accepted
- **Decision:** Plan limits, module access, project limits and payment/price values are evaluated on the server (`tenantHandler`, subscription terms). The browser never supplies limits or prices.
- **Consequences:** Frontend checks are UX only; APIs are the enforcement point.

## ADR-0010 Durable background jobs
- **Status:** Proposed (deferred)
- **Context:** OCR, large DMR imports and report generation can exceed interactive request time; current hosting is serverless.
- **Decision:** Keep existing worker scripts until a queue compatible with the hosting environment is introduced.
- **Consequences:** Long imports run in-request today; retries and visible failure states are limited to the script workers.

## ADR-0011 Shared-warehouse stock allocation
- **Status:** Open
- **Context:** Multiple projects may share a warehouse; inventory is keyed by product + warehouse only.
- **Options:** (a) enforce one project per warehouse, (b) add project allocations per warehouse+product.
- **Decision:** Not decided; no double-counting model has been chosen, so project-wise totals are derived from warehouse ownership only.

## ADR-0012 Project subscription pricing
- **Status:** Proposed
- **Decision:** Pricing is configuration (platform content/plan settings) plus a per-request negotiated snapshot; agreed prices are frozen on the request and billing record.
- **Consequences:** No price is hardcoded in the UI or backend; the Super Admin request workflow is not fully built yet.
