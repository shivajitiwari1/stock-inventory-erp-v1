# Project Subscription Architecture

Status: **Phase 1 complete** (data model applied). APIs, portal pages, pricing, billing and module integration are the next phases - see "Implementation status".

## 1. Model

Projects are tenant data (`projects` in each company schema). Additional-project commercial data is also tenant-scoped so a company's requests, quotations, payments and billing stay isolated with its data.

| Table | Purpose |
|---|---|
| `projects` | Project master: `code`, `name`, location, `status`, plus `projectType`, `managerName`, `startDate`, `endDate`, `isDefault`, `suspendedAt`, `archivedAt` |
| `warehouses` | Added `projectId` (project-specific warehouse) and `shared` (central warehouse usable by every project) |
| `project_requests` | Request + quotation + payment + activation lifecycle with an immutable agreed price snapshot |
| `project_billing` | One billing record per request: base charge, discount, tax, total payable, payment status/reference/verification, subscription validity |

Existing rows are preserved: every change is additive (`ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`).

## 2. Lifecycle

`REQUESTED → UNDER_REVIEW → QUOTATION_SENT → AWAITING_CUSTOMER_ACCEPTANCE → AWAITING_PAYMENT → PAYMENT_VERIFIED → APPROVED → PROVISIONING → ACTIVE`

Plus `REJECTED`, `CANCELLED`, `SUSPENDED`, `EXPIRED`.

Rules:
- Company Admin can only request; only Super Admin can review, price, approve, verify payment and activate.
- Customer acceptance is stored (`customerAcceptedAt`) before payment is due.
- Activation requires a verified payment or an explicitly audited complimentary entitlement.
- Provisioning is idempotent: activation creates the project only if `createdProjectId` is empty, inside one transaction.

## 3. Pricing

- Global default prices are Super Admin configuration data (stored as platform `site_content` keys such as `project_price_monthly`, `project_price_annual`, `project_price_onetime`, `project_price_tax_percent`), never hardcoded in the UI or API.
- A request stores the agreed base charge, discount, tax percent/amount and total in `project_requests` and copies them to `project_billing`. Later price changes never alter an existing request or invoice.
- Super Admin may override the price per request (company-specific negotiation), apply discounts, tax and validity dates.

## 4. Entitlements

Server-side rule: `authorized projects = included (1) + active purchased project subscriptions (+ complimentary allowance)`.

- The existing plan limit (`terms.projectLimit`) remains the included allowance.
- Additional projects become authorized only through an ACTIVE `project_requests` row (or an audited complimentary entitlement).
- Direct project creation through the legacy master API stays blocked by the existing plan-limit check in `tenantHandler`; the request flow is the only path to raise the allowance.
- Suspending one project must not suspend the company or other projects: suspension sets `projects.suspendedAt`/status only.

## 5. Warehouses

- A warehouse belongs to one project (`projectId`) or is shared (`shared = 1`).
- Dropdowns filter by project association plus the user's project/warehouse permission.
- If a company has exactly one active project it is auto-selected; otherwise a project must be chosen.

## 6. Security

- Tenant isolation through the existing schema-qualified pool; no cross-company project IDs are trusted.
- RBAC through `requirePermission` plus project/warehouse ownership checks on every route.
- Entitlement and payment status are always re-read server-side; the frontend cannot set prices, limits or verified payment.
- Maker-checker preserved: Super Admin approval and payment verification are separate from the company's acceptance.
- Audit: request creation, quotation, acceptance, payment verification, approval, rejection, activation, suspension and renewal are written to `audit_logs`.
- Documents continue to use the private Supabase Storage bucket and company-scoped keys.

## 7. Implementation status

Done:
- Tenant migration `0030_project_management.sql` (applied to all tenant schemas and in the tenant template).
- Checkpoint commit before the change.
- Approval UX fixes: the invoice creator no longer sees Approve/Reject actions, reject errors render inside the dialog, and My Approvals blocks deciding your own request.

Next phases:
1. Tenant APIs: My Projects overview, request submission with duplicate guard, customer acceptance.
2. Super Admin APIs + Project Management pages: request review, quotation, payment verification, activation, suspension, renewal.
3. Pricing configuration through Super Admin.
4. Warehouse/project integration in module dropdowns and document inheritance.
5. Project-wise dashboards and reports.
6. Notifications, expiry jobs and full regression tests.
