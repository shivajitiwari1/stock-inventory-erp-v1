# RBAC Matrix

## Legend
- ✅ allowed · ⛔ denied · 🔒 requires explicit permission entry · 🌐 platform-only · 🏢 company-only

## Roles and Portals

| Role | Portal | Description |
|---|---|---|
| **SUPER_ADMIN** | `platform` | Platform SaaS Owner - full system administration |
| **COMPANY_ADMIN** | `tenant` | Company ERP Operations - company-specific access |
| **INVENTORY_MANAGER** | `tenant` | Company Inventory Manager |
| **STAFF** | `tenant` | Company Staff - read-only/limited operations |

## Server Enforcement

- **Deny-by-default API authorization**: `proxy.ts` + `lib/rbac.ts` per-handler checks
- **UI menus mirror these rules but are never the only gate** - backend authorization always applies
- **Platform Super Admin** has access to platform-only routes and APIs
- **Company Admin** has access to company-specific routes and APIs only
- **Cross-company access is always denied** at both UI and backend levels

## Platform Super Admin (7 Groups - Spec Section 12)

Primary sidebar groups (only visible to `portal === 'platform'` users):

1. **Dashboard** - Platform dashboard with SaaS business metrics
2. **Companies** - Company Management (All Companies, Registration Requests, Suspended Companies, Archived Companies)
3. **Module Management** - Available Modules, Company Module Access
4. **Subscriptions & Pricing** - Subscription Plans, Company Subscriptions, Payments & Billing
5. **Customer Support** - Support Tickets, Demo Requests, Customer Enquiries
6. **Website Management** - Landing Page, Branding & Content, FAQs & Legal Pages
7. **Platform Settings** - General Settings, Security & Audit Logs, Backup & Retention, System Health

**Bottom**: theme switch, platform profile, Change Password, Logout

**Prohibited from Super Admin sidebar**: Purchase Orders, Material Requisitions, Procurement, Inventory & Warehouses, Material Issues & Returns, Stock Transfers, DMR Register, Supplier Invoices, Company Master Data, Company Approval Workflows, Company Users & Roles

## Company Admin (13 Groups - Spec Section 14)

Full operational workspace sidebar:

1. Dashboard
2. My Approvals
3. Procurement
4. Material Receipts
5. Inventory & Warehouses
6. Material Issues & Returns
7. Document Management
8. DMR Register
9. Supplier Invoices
10. Reports & MIS
11. Master Data
12. Administration
13. Account

**Bottom**: theme switch, company profile, Change Password, Logout

## Role-Based Access Control

| Action | SUPER_ADMIN (platform) | COMPANY_ADMIN (tenant) | Cross-company |
|---|---|---|---|
| View platform dashboard | ✅ | ⛔ | ⛔ |
| Access company workspace | ⛔ | ✅ | ⛔ |
| Manage company users/roles | ⛔ | ✅ (own company only) | ⛔ |
| Access company profile | ⛔ | ✅ | ⛔ |
| Access company dashboard (read-only) | ⛔ | ✅ | ⛔ |
| Module enable/disable (global) | ✅ | ⛔ | ⛔ |
| Module hide/disable (company) | ✅ | ✅ (per company entitlements) | ⛔ |
| Subscription plan changes | ✅ | ⛔ (contact platform support) | ⛔ |
| Backup/export/restore company | ⛔ | ✅ (own company only) | ⛔ |
| Access any other company's records | ⛔ | ⛔ | ⛔ |
| Access unmapped API path | ⛔ (deny-by-default) | ⛔ | ⛔ |
| Direct URL access without proper auth | ⛔ | ⛔ | ⛔ |

## Module Access Control

| Module | UI Visibility | Backend Authorization |
|---|---|---|
| **Platform modules** (dashboard, companies, modules, subscriptions, support, website, settings) | Visible only to `portal === 'platform'` | `proxy.ts` + `lib/rbac.ts` enforce `portal === 'platform'` |
| **Company modules** (procurement, inventory, warehouses, mrn/grn, mis, dmr, invoices, reports, masters, administration) | Visible only to `portal === 'tenant'` and company membership | `proxy.ts` + `lib/rbac.ts` enforce company membership + module entitlements |
| **Module disable** | Hides from navigation AND blocks direct route/API/job access | Validates dependencies, preserves data/stock integrity, invalidates stale entitlements without redeployment |
| **Module enable** | Global availability | Company-specific entitlements applied |

## API Access Control

| API Endpoint | SUPER_ADMIN (platform) | COMPANY_ADMIN (tenant) |
|---|---|---|
| `/api/auth/me` with `portal=platform` | ✅ Returns platform user, `company = null` | N/A |
| `/api/auth/me` with `portal=tenant` | N/A | ✅ Returns tenant user, `company = own company` |
| `/api/admin/*` | ✅ (platform-only routes) | ⛔ (company membership required) |
| `/api/company/*` | ⛔ (platform-only) | ✅ (company membership required) |
| `/api/superadmin/*` | ✅ | ⛔ |
| `/api/company-users` | ⛔ | ✅ (own company users only) |
| `/api/users` (cross-company) | ⛔ | ⛔ |

## Access Control Principles

1. **Never trust an unvalidated company ID or database name supplied by the browser**
2. **Platform Super Admin must never be a tenant Company Admin by implication**
3. **Company Admin must never access platform account management or platform CRUD**
4. **Module disable hides menus AND blocks direct route/API/job access according to policy**
5. **Module enable validates dependencies, preserves data and stock integrity**
6. **Public pricing follows published plan versions; historical invoices remain unchanged**
7. **Company suspension/reactivation enforced at session level and API gate**
8. **Backup/export/restore requires verification and authorization**
9. **Archive/deletion eligibility follows six calendar months after verified backup/archival**
10. **Actual irreversible purge remains disabled during development; test via synthetic tenants and dry-run only**

## Notes

- ADMIN role bypass is **within its own company only**; cross-company access is always denied
- Self-approval is rejected for every role, including SUPER_ADMIN
- Session revocation and permission edits take effect on the next request
- All sensitive access is audited
- Direct URLs and APIs are protected by backend authorization, not just sidebar visibility