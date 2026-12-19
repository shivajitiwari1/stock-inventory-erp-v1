# Medhavya Stock Inventory ERP — Super Admin Control Panel
**Version:** 1.0 | **Date:** 18 December 2026 | **Scope:** Local implementation and verification only

## 1. Purpose and authority

This is the approved Super Admin navigation, functionality and security addendum to `FINAL_MEDHAVYA_ERP_SAAS_MASTER_V3.md`. Read that master specification, AGENTS.md and the existing implementation reports before making changes. This addendum governs the Super Admin user experience and the platform/company separation; all existing ERP, security, tenant database, lifecycle and business integrity requirements in the master remain applicable. Do not replace the project or repeat already verified work. When requirements conflict, preserve the stricter security boundary and document the decision.

**Platform Super Admin is the SaaS owner control panel. Company Admin is the ERP business operations panel.**

The current screenshots indicate that an account labelled Platform Super Admin has appeared in the Company Workspace, on company Master Data and User Management screens, with a Company Administrator role label. Company Settings has blank values; the sidebar has multiple active links; a Brands URL renders Categories and UOM. These are observed UI inconsistencies, not proof of a particular backend defect. Audit actual authentication, identities, memberships, session audience, routing and database ownership before fixing them.

### Execution authority

The agent is authorized to inspect the repository, modify and refactor local code, implement missing functionality, run safe additive migrations, install necessary free local dependencies, test and repair defects without routine approvals. Create a local checkpoint and verify database and private storage backups before risky changes. Preserve verified user identities, credential hashes, company records, historical DMR, stock ledger, transactions and attachments. Preserve the existing Platform Super Admin credentials and the intended Oasis Company Admin account; never silently grant platform privileges to a tenant identity. This addendum does **not** authorize another database reset. If Oasis is missing or duplicate/ambiguous records exist, investigate and reconcile safely; create it only via authorized local provisioning if genuinely absent, and seed only missing synthetic demo fixtures. Do not rename or delete customer records merely to correct labels. Do not change passwords unnecessarily. Stop only the affected action if a genuine destructive, identity or environmental blocker exists; continue other safe tasks and report it.

**Local only:** no deployment, public exposure, GitHub push, remote database access, cloud provisioning, live payments, paid services, real outbound communications or external business document uploads. Do not modify the original corrupted XAMPP data directory or remove historical source files or backups. Do not hardcode passwords. Do not claim completion without evidence.

## 2. Final architecture and route boundaries

Retain the existing Next.js App Router, React, TypeScript, Tailwind, MariaDB and private local files. Prefer a modular monolith, not a new application or microservice fleet.

| Surface | Canonical route direction | Identity and access |
|---|---|---|
| Public website | /, /pricing, /register, /support, /demo | Public published content, protected write forms |
| Company login | /login or existing company-specific login | Verified company identity and membership |
| Company workspace | /dashboard and existing ERP routes | Tenant identity, current company, permissions, entitlements |
| Platform login | /super-admin/login | Platform identity and MFA only |
| Platform workspace | /super-admin/dashboard and /super-admin/* | Platform identity with platform permissions only |
| Platform APIs | /api/platform/* | Explicit platform authorization per method/action |
| Company APIs | Existing tenant APIs or /api/company/* | Authorized tenant context and action checks |

These paths are proposed canonical targets aligned with V3; inspect existing route conventions, preserve valid links via guarded redirects where necessary and document the actual route map. The old /admin prefix does not itself confer platform access: classify legacy routes by their real business purpose. Protect both rendering and APIs. Keep separate layouts, data providers, authentication audiences, cookie namespaces, cache namespaces and redirect rules. Platform login should lead to platform dashboard; tenant login should lead to authorized company dashboard. No fallback to a default company when context is missing.

### Data boundary

- Platform logical database: platform principals, sessions, company registry, provisioning, plans/versions, subscriptions, entitlements, usage summaries, support, website, billing and platform audit.
- Each company: separate logical MariaDB database and least-privilege runtime account, tenant-specific private document storage, company users/roles, master data, procurement, inventory and ledger, approvals, DMR and all operational records.
- Shared MariaDB server is acceptable for the first client; separate logical databases are not separate hardware failure domains.
- Use the verified tenant resolver and immutable tenant ID, not names, query parameters, browser headers or a mutable global current-company value. Fail closed. Keep platform runtime DB access restricted to platform metadata; expose only approved summary metrics via tenant-scoped reporting jobs/outbox and reconciliation, not unrestricted cross-schema SQL.
- Background workers, files, exports, cache keys, idempotency keys and connection pools must be scoped by verified tenant identity. Bound all pool sizes.

## 3. Exactly seven primary sidebar groups

Use the existing dark navy/slate and blue-purple gradient theme, actual theme variables, Lucide icons, clear active states, consistent text and accessible keyboard navigation. Keep the navigation short. The page hierarchy below is the approved information architecture; additional tabs are contextual, not additional main sidebar items.

| Order | Main menu | Icon suggestion | Children / canonical route direction |
|---|---|---|---|
| 1 | Dashboard | layout-dashboard | /super-admin/dashboard |
| 2 | Companies | building-2 | All Companies; Registration Requests; Suspended Companies; Archived Companies |
| 3 | Module Management | layers | Available Modules; Company Module Access |
| 4 | Subscriptions & Pricing | credit-card | Subscription Plans; Company Subscriptions; Payments & Billing |
| 5 | Customer Support | headset | Support Tickets; Demo Requests; Customer Enquiries |
| 6 | Website Management | globe | Landing Page; Branding & Content; FAQs & Legal Pages |
| 7 | Platform Settings | settings | General Settings; Security & Audit Logs; Backup & Retention; System Health |

Bottom area: theme switch; Platform Super Admin profile; Change Password; Logout. Profile may open a platform-specific account page. Do not expose company profile or company employee management from here. Theme preferences may be stored per identity without affecting authorization.

### Sidebar interaction details

- Main groups are collapsible; by default expand only the active group. Clicking a parent navigates or expands consistently. Highlight exactly one current leaf plus its ancestor group, never unrelated siblings.
- Match exact normalized pathname and relevant tab/query state; use longest-specific match and distinct route IDs. No broad prefix matching that makes every /company-settings tab active.
- Search finds authorized navigation entries only. Provide a clear empty result; search must not expose hidden/disabled routes.
- Responsive desktop collapse, accessible icon tooltips, mobile drawer, escape key, focus restoration, scrollable nav area with pinned profile/footer, no overlap between search and menu.
- Breadcrumb: Platform / Companies / Oasis / Modules; correct title and selected company banner. Use explicit workspace labels. Only one authoritative navigation registry shared with permission and module mappings; UI visibility does not replace API checks.
- No dummy routes, placeholder forms, duplicate menu links or decorative submenu overload. Show real loading, empty, error and retry states. Do not advertise unfinished features as available.

## 4. Dashboard — SaaS owner overview

**Route:** /super-admin/dashboard. Keep dashboard focused on managing a subscription business; do not render the company inventory dashboard here.

Show compact KPI cards: registered companies, active companies, pending registrations, suspended companies, active subscriptions, expiring subscriptions, verified recurring revenue, outstanding payments, open support tickets. Add recent companies, upcoming renewals, pending registrations, recent tickets and actionable resource warnings. Hide or show additional chart sections based on meaningful data; with one company, an empty chart should say why rather than invent a trend.

- Use actual server-derived figures. Separate contracted monthly recurring revenue from verified cash receipts; normalize annual contracts by 12, exclude tax, trials, one-time fees and unverified payments from contracted recurring revenue; document status/date rules.
- Show counts and links to relevant filtered company or subscription lists; paginate list data, filter by date/status/plan as appropriate.
- Resource summary: storage consumption, OCR usage, tenant pool/worker health, backed-up status and local disk pressure. Don't expose credentials or raw internal logs.
- Empty values are explicit (zero only where true, otherwise unavailable/not applicable); authorization errors must not masquerade as zero.

## 5. Companies management

### 5.1 All Companies
**Route:** /super-admin/companies. Proposed filtered subpages or validated query views for pending registration, suspended and archived lists; avoid duplicated implementations.

Table fields: company name, code, administrator name/email (authorized platform metadata), plan, company status, subscription status/expiry, enabled module count, registered date and Actions. Optional usage indicator. Provide search, status/plan filters, pagination, sort, safe empty states and bounded export of permitted platform metadata.

Row actions: View Company, View Dashboard, Manage Modules, Manage Subscription, Suspend/Reactivate. Place high-risk operations in detail screens with permissions, reason and confirmation. Never expose database credentials.

### 5.2 Registration Requests

View company application, selected eligible plan, contact and consent/verification status. Approve, reject with a non-sensitive reason, or request clarification. Explicit local manual verification is acceptable; do not fake an email/SMS verification event. Apply controlled provisioning quotas and a durable idempotent state machine. Only authorized approval may create a tenant DB, restricted account, private storage, migrations and baseline configuration. Mark READY only after integrity checks. Never create unlimited databases directly from a public unauthenticated request. Provisioning failures must be visible and retryable without wiping existing data.

### 5.3 Suspended and Archived Companies

Treat company status, subscription status and provisioning state independently. Suspension blocks ordinary company access and fences new writes/jobs; handle in-flight work safely and revoke/restrict sessions. Preserve data. Reactivation validates subscription and provisioning. Archived companies are recoverable according to retention rules; no automatic deletion merely due to expiry or suspension.

### 5.4 Selected-company detail — six tabs

**Route direction:** /super-admin/companies/[companyId] with validated tabs or dedicated child routes. Resolve companyId server-side through the platform registry and platform authorization. Keep identity as Platform Super Admin throughout.

| Tab | Required content |
|---|---|
| Overview | Actual company profile, code, administrator contact, created date, status, plan, permitted counts, usage, sanitized DB readiness and last migration/backup status |
| Company Dashboard | Read-only company-specific approved operational summary |
| Modules | Effective module entitlements, plan defaults, overrides, dependency warnings |
| Subscription | Assigned plan/version, price, billing dates, payments, entitlements and usage limits |
| Security | Secure admin reset, session revocation, suspend/reactivate, relevant audit history |
| Backup & Retention | Backup/export status, guarded restore, archive/deletion timeline and legal holds |

Do not fetch a tenant's full records merely to render these tabs. Context is explicit on every request. Show a selector or Back to Companies navigation. Do not allow the selected-company context to leak into another tab, URL, browser session or concurrent request. Test rapid company switching.

### 5.5 Company Dashboard — authorized read-only summary

Banner: **Viewing [Company Name] — Read-only Super Admin access**; show data timestamp and Back to Platform Dashboard. Use a dedicated platform reporting API and aggregate allowlist. Suggested summary: material item count, warehouse count, open PO count, pending/posted receipt counts, issue count, pending approvals, low/out-of-stock item counts, project count and trend counts. Stock valuation, exact quantities, per-product/warehouse stock and purchase/invoice pricing can be sensitive; do not expose them by default unless expressly authorized via a narrower documented policy consistent with V3. Avoid adding quantities with incompatible UOM. Do not expose item-level inventory, receipts, supplier bills, DMR rows, employee secrets, file attachments or operational drilldown into tenant CRUD. Keep summary data tenant-scoped, bounded, freshness-labelled and audit important access. Never use a tenant admin session, impersonate a tenant user, create documents, approve, edit, delete, post or alter stock from this view. No mutation actions or company navigation. The same applies to direct URLs and API calls.

### 5.6 Security and company password resets

Only authorized platform admins with recent reauthentication/MFA may reset the verified target tenant administrator's credentials; use a short-lived, one-time reset token or secure temporary credential with forced change. Hash reset tokens at rest, invalidate older reset tokens and sessions, audit actor/company/target/reason/outcome without secrets, rate limit and use a secure local handoff. Never display current passwords/hashes or reset another platform principal through company APIs. Company admin can manage employees within tenant permission boundaries, not modify/delete platform principals; protect the last valid company admin from accidental demotion/deactivation.

### 5.7 Backup, restore, archive and deletion

- Create verified tenant-specific database and document backups with manifest, hashes, schema version, counts and a tested restore procedure. Encrypt packages and authorize short-lived downloads with audit.
- Exclude other tenants, platform secrets, DB passwords, active session secrets and internal notes. A customer-portable export excludes account credential hashes by default; disaster-recovery package with hashes, if required, is restricted to privileged restore operators.
- Separate backup and restore privileges from ordinary runtime and destructive provisioning worker roles.
- For explicit deletion requests: fence writes/jobs, revoke sessions, produce verified recoverable backup, archive company, establish six-calendar-month eligibility from verified backup/archival per master, allow authorized recovery, respect legal holds and applicable retention. Record deadline in the platform DB. Purge is guarded, audited, idempotent and independently checked; no early purge, no effect on other companies. Do not enable real irreversible purge during local testing. Simulate time and use disposable synthetic tenants for tests. Suspension or expiry must never trigger deletion.
- Backup creation, download, restore, archive/cancel deletion actions require scoped permissions and high-risk reauthentication/confirmation. Restore must validate ownership and tenant identity; never restore over the wrong tenant.

## 6. Module Management

### 6.1 Available Modules
**Route:** /super-admin/modules. Single registry of stable module keys, display name, description, availability, required dependencies, plan mappings and number of entitled companies. Do not invent modules or duplicate existing identifiers. Global availability changes require impact preview, explicit reason and step-up verification; protect identity, security, core stock integrity and recovery capabilities from accidental disabling.

### 6.2 Company Module Access
Select company, display plan entitlement, override and effective state. Link to the same company Modules tab implementation; do not build a second independent editor.

Suggested catalog grouping (map to actual implemented feature keys):

| Group | Modules |
|---|---|
| Procurement | Material/Purchase Requisition, RFQ/Quotations, Purchase Order, Purchase Return |
| Receipts | Gate Entry, MRN (Material Received Note), GRN (Goods Receipt Note), Quality Inspection |
| Warehouse | Inventory, Warehouse Stock, Ledger, Reservations, Transfers, Physical Count, Adjustments |
| Material Operations | MIS (Material Issue Slip), Material Return, Consumption |
| Data and Documents | DMR, Receipt Attachments, OCR |
| Governance | Approval Workflows, Supplier Invoices, Reports and Exports |

Keep mandatory master/auth/security dependencies intact. MRN and GRN must follow existing business semantics and never double-post stock. Do not use MRN to mean Material Issue Slip.

Effective access = valid company state + current subscription/approved overrides + global module availability + action-level user permission + resource ownership and constraints. Label plan-included, override-enabled, disabled, unavailable and dependency-blocked accurately. Validate dependencies and in-flight operations before turning off a module. Refuse harmful disable requests or provide a controlled, documented transition; preserve historical transactions, audit and recovery access according to policy. Audit changes and invalidate stale entitlement caches. The company sidebar and backend use the same authoritative entitlement decision. No redeployment needed. No unrestricted Enable All/Disable All bypassing dependencies or permission checks.

## 7. Subscriptions & Pricing

| Submenu | Route direction | Required functionality |
|---|---|---|
| Subscription Plans | /super-admin/plans | Create/edit draft plans, versioning, publish/archive, feature comparison |
| Company Subscriptions | /super-admin/subscriptions | Current plan, renew/change, expiry reminders, trials, approved overrides |
| Payments & Billing | /super-admin/billing | Subscription invoices, payment records, manual verification, revenue summary |

Support configured Basic/Starter, Professional, Enterprise and custom plans without duplicating equivalent existing plan identifiers. Plan attributes: currency, monthly/annual price, tax treatment, trial duration, module list, user/warehouse/project/storage/OCR allowances, support tier and effective dates. Explicitly represent unlimited limits only when authorized; zero is not unlimited. Publish only verified functionality. Public pricing reads published plan versions, not hardcoded demo prices. Keep old plan versions, invoices and agreed prices immutable; apply migrations/overrides only at authorized effective date. Verify payments manually in local demo; no live gateway, no fabricated paid status. Distinguish complimentary/demo/trial from paid subscriptions.

Billing list filters by company, date, payment status and plan. Revenue calculation distinguishes confirmed receipts, recurring contracted revenue and outstanding balances. Do not conflate customer ERP supplier invoice data with platform subscription billing.

## 8. Customer Support

| Submenu | Route direction | Required functionality |
|---|---|---|
| Support Tickets | /super-admin/support | Assign, category, priority, conversations, status, resolution |
| Demo Requests | /super-admin/enquiries filtered by demo | View, qualify, schedule locally, close |
| Customer Enquiries | /super-admin/enquiries | Public sales/support enquiries separate from authenticated tickets |

Ticket author/company ownership, scoped attachments and internal platform notes must be separated from tenant responses. Implement valid ticket transitions and audit. Public forms rate-limited, validated, persisted and protected from spam. No external messages or calendar sends without authorization. Do not expose other companies' tickets or customer private ERP files as a side effect of support. Use an explicit scoped support-access policy if ever approved; no default impersonation.

## 9. Website Management

| Submenu | Route direction | Required functionality |
|---|---|---|
| Landing Page | /super-admin/website | Structured sections, feature list, industries, demo content, draft/preview/publish |
| Branding & Content | /super-admin/website/branding or tab | Logo, theme tokens, contact details, navigation, SEO, announcements |
| FAQs & Legal Pages | /super-admin/website/content or tabs | FAQ/knowledge base, terms, privacy, refund and retention policy drafts/versioning |

Reuse approved dark navy/blue-purple homepage design and actual theme variables. Use synthetic dashboard screenshots and realistic locally stored imagery; never publicize genuine customer records. Dynamic pricing comes from published plans; feature visibility comes from availability. No arbitrary executable HTML or JavaScript. Validate uploaded assets and content. Legal text requires owner/legal review before publication. Preview and publishing are local only.

## 10. Platform Settings

Keep advanced items as tabs rather than additional primary menu groups.

- **General Settings:** brand defaults, registration rules and approval policy, timezone/currency defaults, local email settings (no live send), configuration validation and protected secrets.
- **Security & Audit Logs:** platform administrator account management, MFA/recovery, sessions, security event review and append-only audit. Restrict privileged actions and protect last platform administrator. Paginate and filter logs; do not expose credentials or password hashes.
- **Backup & Retention:** global backup schedules/policy, protected backup vault, restore-test status, lifecycle rules, purge dry-run worker and legal hold settings. Company actions remain in selected-company tab.
- **System Health:** version/schema status, tenant readiness, bounded connection pool status, local disk/backup/job usage, failure and retry queue, OCR worker health, resource limits and sanitized error messages. Separate observability from operational tenant detail.

Provide quotas for registration/provisioning, company active users, storage/uploads/pages, OCR CPU concurrency/timeouts/retries, API rate limits and bounded pools. Enforce atomically where required, reconcile reservations on failure, monitor pressure, avoid unlimited autoscaling. Keep test budgets small for one client and future scaling; no claim of a guaranteed cloud hard spending cap. No cloud resources are to be created.

## 11. Roles and permission model

| Capability | Platform Super Admin | Company Admin | Company employee |
|---|---|---|---|
| Platform dashboard, plan and module catalog | Authorized | Denied | Denied |
| Company registration, suspend/reactivate | Authorized | Denied | Denied |
| Company-specific entitlements/subscription management | Authorized | Own subscription read/request only | Only if specifically permitted |
| Selected-company approved aggregate dashboard | Read-only, audited | Own company operational dashboard | Own authorized summary |
| Reset Company Admin | Scoped with MFA/reason | No platform action | Denied |
| Company users/roles/master/transactions | Denied through platform identity | Own company, scoped | Per assigned permissions |
| Stock posting/approvals | Denied | Only explicitly authorized workflow actions, maker-checker applies | Per permission and maker-checker |
| Company backup/export/restore | Authorized controlled lifecycle | Own permitted export/request | Denied unless delegated |
| Support | Scoped platform support | Own authorized tickets | Own/assigned authorized tickets |
| Platform audit/settings | Authorized | Denied | Denied |

Do not infer role from a display name, a generic ADMIN string, legacy account or caller-supplied header. Audit current principal and memberships; if Platform Super Admin is in tenant User Management, distinguish a wrongly labelled tenant user from a duplicated platform principal. Correct mapping with verified IDs and dependencies, preserve original platform password hash/MFA/recovery, no silent promotion or deletion. Revoke affected stale sessions after changes. The intended Oasis tenant administrator email is shivajitiwariint@gmail.com; verify identity and real existing membership. Do not store or print passwords in these files. Existing credentials should remain unchanged. Local demo is not permission to weaken production authentication.

### Server enforcement

- Separate platform and company session audiences/cookie names and signing secrets where retained JWTs are used. Verify current principal, revocation, role permissions, account/company state on each protected request. MFA-pending sessions cannot access platform APIs.
- Explicit deny-by-default route/method/action registry; check permission, company context, entitlement and resource ownership at the handler/service layer. Standard safe 401/403/404 behavior, no cross-tenant existence disclosure. Browser navigation hiding is insufficient.
- CSRF/session-bound protection for writes, validate origins/hosts and input, use parameterized SQL and safe identifiers, rate limit login/reset/public forms and sensitive actions. Secure cookies and documented localhost exception; CSP/headers and safe content rendering; no secret-bearing logs.
- Audit sensitive actions with actor identity, target tenant, action, previous/new state, reason, time, request ID and outcome; redact credentials/tokens. Require step-up authentication for risky operations.
- Reject direct platform-to-tenant CRUD, direct tenant-to-platform access, role escalation, stale/forged sessions, tenant ID/header spoof, wrong DB selection, file access and disabled-module direct URLs. Do not bypass existing stock, approval or document-sequence transaction rules.

## 12. Fix existing company UI regressions without expanding platform scope

1. Verify intended Oasis Company Admin membership and company database identity; sidebar/profile name comes from authenticated tenant metadata. Never hardcode names or use fallback Medhavya context.
2. Company User Management must show only authorized tenant users; no platform principal. Correct generic demo roles only after verifying intended role/permissions. Protect the last Company Admin.
3. /admin/masters?entity=brands and all other entity routes must render their correct entity-specific master screens; choose an allowed entity mapping, validate query parameters, fix data handlers and CRUD routes. Do not duplicate pages. Preserve referenced records; deactivate rather than destructive delete where needed.
4. Company Settings loads actual own company profile, status and plan. My Profile is personal; My Subscription and Usage & Limits show real current values. Distinguish loading, unavailable context, not-applicable and error.
5. Correct active nav matching throughout both layouts.
6. Preserve operational company menus: Dashboard, My Approvals, Procurement, Material Receipts, Inventory & Warehouses, Material Issues & Returns, Document Management, DMR Register, Supplier Invoices, Reports & MIS, Master Data, Administration, Account. Apply permissions/entitlements. No platform menus within tenant navigation.

## 13. Implementation sequence and gate criteria

| Phase | Work | Gate |
|---|---|---|
| A (P0) | Audit routes, auth/audience, user IDs, memberships, DB ownership, existing reports and backups | Defects reproduced; current root cause evidenced; backup verified |
| B (P0) | Correct principal/session/tenant context; separate layouts/login redirects/route authorization | Negative API tests and fresh dual-browser sessions pass |
| C (P0) | Centralized menu registry and platform dashboard; fix nav active states | All seven groups map to correct pages, no operational menus |
| D (P0) | Company list/detail, read-only summary, module entitlements, suspension, reset | Company isolation, mutation denial and entitlement tests pass |
| E (P1) | Subscription pricing/billing, support, website management, settings | Real DB persistence, permissions and public synchronization tested |
| F (P1) | Backup/retention, resource caps, company UI regressions | Verified recovery and isolated dry-run deletion; no data loss |
| G | Complete regression, security, accessibility and documentation | All required evidence reported; no false completion claims |

Do not stop after a plan or screenshot. Continue through safe phases, but identify actual blockers and distinguish proposed/completed work. Use existing tested engines rather than duplicating domain services.

## 14. Acceptance test matrix

Every test should identify setup, principal, target tenant, action, expected result, actual result and evidence. Use local MariaDB and disposable fixtures; do not perform destructive tests on Oasis or original XAMPP datadir. At least two isolated synthetic tenants for adversarial testing. Keep final active customer list as intended; do not erase existing data to satisfy a count.

| ID | Scenario | Expected result |
|---|---|---|
| AUTH-01 | Fresh platform login and MFA | Platform dashboard, correct audience, seven platform groups |
| AUTH-02 | Fresh Oasis Company Admin login | Correct company dashboard, own tenant identity and menus |
| AUTH-03 | Company credential/session at platform endpoint; platform session at tenant CRUD | Denied, no fallback or implicit privilege |
| AUTH-04 | Concurrent sessions, stale cookie, forged headers, revoked session | Explicit correct context or denial |
| NAV-01 | Enumerate all platform sidebar links/buttons | Real correct routes, no operational CRUD, no dead links |
| NAV-02 | Company & master query/tab navigation | Correct entity screen; only intended leaf/ancestor active |
| NAV-03 | Desktop collapse/mobile drawer/keyboard/search | Accessible and responsive, no unauthorized menu exposure |
| TEN-01 | Selected company summary, rapid A/B switch | Correct scoped metrics and banner; no leakage |
| TEN-02 | Direct cross-tenant IDs, file and report requests | Denied without data exposure |
| TEN-03 | Platform summary attempts to create/approve/post/edit company record | Denied at API/service; ledger unchanged |
| TEN-04 | Wrong database credentials/tenant marker | Fail closed; no shared/global fallback |
| ENT-01 | Disable and re-enable optional module | Menu + route + API + jobs obey state; history preserved |
| ENT-02 | Invalid dependency disable, global disable impact | Rejected or controlled authorized transition; audit recorded |
| LIFE-01 | Registration approval, duplicate/retry/interruption | One ready tenant, no unbounded provisioning, no data bleed |
| LIFE-02 | Suspend/reactivate and stale sessions | Operations blocked and sessions revoked/restricted; data retained |
| SEC-01 | Admin reset, wrong-tenant/expired/replayed token | Only correct target reset; old sessions invalid; no plaintext |
| SEC-02 | Company users list and platform user edit/delete attempts | No platform identity in list; denied mutations |
| BILL-01 | Publish new plan/version, assign renewal | Public pricing updates; old invoices and terms preserved |
| BILL-02 | Trial/demo/manual verification | Correct statuses and metrics; no fabricated payment |
| SUP-01 | Create/view ticket, internal notes, attachments | Authorized visibility only; no cross-company leakage |
| WEB-01 | Publish allowed content, unsafe content, unpublished legal draft | Valid publish only; safe rendering; draft restricted |
| BKP-01 | Tenant backup and restore drill to scratch DB | Counts, hashes, relationships and stock ledger reconcile |
| BKP-02 | Retention before/after six months, hold, wrong tenant, dry-run | Guarded eligible-only behavior; no real purge |
| RES-01 | Quota exhaustion, upload/page limits, concurrent jobs | Bounded work/rejection, no quota bypass or unlimited retries |
| REG-01 | Existing PO/MRN/GRN/MIS, stock, DMR and approval flows | Regression passes; no duplicate posting or changed balances |
| UI-01 | Correct Company Settings and My Profile values | Actual identity/plan/usage, no blank silent failures |

Run TypeScript, ESLint on touched files (plus repository lint if configured), production build, local start, unit/integration/concurrency/security and Playwright end-to-end tests. Use actual project scripts, record command exit codes and pass/fail counts. Verify UI from clean browser sessions for both roles; inspect real API status and database outcomes. A screenshot, menu existence or successful build does not certify tenant isolation. Report all skipped tests and reasons.

## 15. Documentation and final handover

Update actual repository files (reuse existing names where present):

- docs/SAAS_ADMIN_ARCHITECTURE.md — route, identity, tenant and platform boundaries
- docs/MENU_STRUCTURE.md — exact seven primary groups and actual route registry
- docs/RBAC_MATRIX.md — permission/action matrix and tests
- docs/SECURITY_VERIFICATION_REPORT.md — negative tests and actual controls
- docs/IMPLEMENTATION_PROGRESS.md — status with evidence after each phase
- docs/FINAL_ACCEPTANCE_REPORT.md — commands, results, remaining blockers, local URLs, credential handoff without secrets
- docs/DEMO_DATA_SETUP.md — only if synthetic fixtures were added; document source and reconciliation

Final response from agent: concise implemented/not implemented/blocked table, changed files/migrations, backup/restore evidence, actual test totals, known limitations and next action. Do not report production-ready status or claim the screenshots prove backend security. No deployment.

**Final decision:** seven platform groups only; company operations remain in Company Workspace. Preserve the current Oasis/demo environment and existing Super Admin credentials. All changes remain local.
