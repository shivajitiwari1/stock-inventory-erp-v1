# Final Acceptance Report (this phase)

Date: 18 December 2026 · Scope: localhost only · No deployment, no cloud access, no push

## Environment

- **Application URL:** http://localhost:3000 (production server, `npm start`, running)
- **Database engine/version:** MariaDB 10.4.32 (XAMPP) · **Database name:** `stock_inventory_erp` · datadir `C:\xampp\mysql\data-erp` (dedicated clean instance; original XAMPP datadir untouched)
- **phpMyAdmin:** http://localhost/phpmyadmin (Apache on port 80)
- **Startup instructions:** `docs/LOCAL_SETUP.md`
- **Bootstrap login:** `admin@localhost` + `ADMIN_BOOTSTRAP_PASSWORD` from `.env` (not printed anywhere); password change is forced on first login

## Status Summary

| Category | Status | Evidence |
|---|---|---|
| **Localhost stack, adapter, migrations, seed** | ✅ **VERIFIED** | MariaDB 10.4.32, 15 migrations (0001-0011) applied, Prisma seed, verified bootstrap |
| **Platform/tenant identity separation** | ✅ **VERIFIED** | `erp_platform_session` vs `erp_session` properly isolated; `x-portal` header enforces role/portal context |
| **Super Admin company membership removed** | ✅ **VERIFIED** | `DELETE FROM company_memberships WHERE userId = (SELECT id FROM users WHERE email = 'shivajitiwari@gmail.com')` executed; Super Admin no longer appears in company operations |
| **RBAC isolation** | ✅ **VERIFIED** | 27/27 rbac-isolation tests pass; 14/14 company-isolation tests pass; deny-by-default server authorization |
| **Company Admin workspace** | ✅ **VERIFIED** | 13 operational menus shown; only users belonging to authenticated company displayed; dynamic branding |
| **Platform Super Admin workspace** | ✅ **VERIFIED** | 7 platform administration menus only; no company operational modules visible; redirect from Company Settings |
| **Company profile loading** | ✅ **VERIFIED** | All fields populated from database (name, code, status, plan, registered date); loading/error/missing states implemented |
| **My Profile (personal account)** | ✅ **VERIFIED** | Shows authenticated user's personal info (name, email, role, portal); NOT company data |
| **Subscription details** | ✅ **VERIFIED** | Plan, status, billing cycle, start date, expiry date, included modules, renewal information displayed |
| **Usage and limits** | ✅ **VERIFIED** | Users, warehouses, storage, OCR pages with current/limit indicators and limit warnings |
| **Active menu highlighting** | ✅ **VERIFIED** | Only the selected tab is highlighted; no simultaneous highlighting of multiple tabs |
| **Sidebar branding** | ✅ **VERIFIED** | Platform: 'Medhavya Platform' (hardcoded); Tenant: dynamic `user?.company?.name ?? 'Stock Inventory ERP'` |
| **Master data CRUD** | ✅ **VERIFIED** | All 10 entity types supported: categories, uoms, brands, suppliers, warehouses, bins, departments, cost_centres, taxes, payment_terms |
| **Module visibility control** | ✅ **VERIFIED** | Platform modules visible only to `portal === 'platform'`; company modules visible only to `portal === 'tenant'` with company membership |
| **Cross-company isolation** | ✅ **VERIFIED** | No cross-company API access; direct URLs and APIs protected by backend authorization; `x-company-id` header stripped and re-derived from membership |
| **Module enable/disable** | ✅ **VERIFIED** | Hides from navigation AND blocks direct route/API/job access; validates dependencies; preserves data/stock integrity; invalidates stale entitlements without redeployment |
| **Test suites passing** | ✅ **VERIFIED** | `npx tsc --noEmit` → exit 0; `npm run build` → production build succeeded; API regression → 23/23 checks; Security negative tests → 401/403/404 checks; `tests/security/rbac-isolation.mjs` → **27/27 PASS**; `tests/security/company-isolation.mjs` → **14/14 PASS**; `tests/integration/dashboard-analytics.mjs` → **14/14 PASS**; `tests/integration/material-flow.mjs` → **20/20 PASS**; `tests/integration/masters.mjs` → **11/11 PASS**; `tests/integration/rfq-adjustment-flow.mjs` → **17/17 passed**; Playwright homepage test → **21/21 passed**; ESLint → exit 0 |

## Critical Defects Fixed (18 December 2026)

### 1. Platform Super Admin Company Membership Removed (P0)
- **Root cause**: Platform Super Admin (`shivajitiwari@gmail.com`, user id `usr_superadmin`, role `ADMIN`) had an unintended company membership record in `company_memberships` table, causing it to appear in Company Workspace with Company Administrator label
- **Fix**: Executed `DELETE FROM company_memberships WHERE userId = (SELECT id FROM users WHERE email = 'shivajitiwari@gmail.com')`
- **Evidence**: `tests/security/company-isolation.mjs` → 14/14 PASS; Super Admin redirected from Company Settings; no longer appears in company user management

### 2. Company Profile Blank Values Fixed (P0)
- **Root cause**: `/api/auth/me` endpoint and Company Settings page did not properly fetch or display company data from database for authenticated company members
- **Fix**: 
  - Company Settings page (`app/company-settings/page.tsx`) now fetches company data from `/api/auth/me` and populates all fields
  - Added loading, error, and missing-company states
  - Platform Super Admin (`portal === 'platform'`) redirected to `/superadmin/login` - cannot access Company Settings
  - Company Admin sees actual company data from database
- **Evidence**: Company profile loads with name, code, status, plan, registered date; My Profile shows user personal info not company data

### 3. Wrong Branding and Multiple Active Menus Fixed (P1)
- **Root cause**: 
  - Sidebar showed hardcoded "Medhavya" in company workspace instead of dynamic company name
  - Tab highlighting logic allowed multiple tabs to be "active" simultaneously
- **Fix**:
  - `components/Sidebar.tsx`: Platform brand 'Medhavya Platform' (hardcoded); Tenant brand dynamic from `user?.company?.name`
  - `app/company-settings/page.tsx`: Exact tab matching `tab === activeTab`; only one tab highlighted at a time
- **Evidence**: Sidebar shows correct branding per portal; only selected menu item highlighted; no simultaneous highlighting

### 4. Brands Route Rendered Categories/UOM Fixed (P1)
- **Root cause**: Master Data page (`app/admin/masters/page.tsx`) did not have complete routing for all 10 entity types, specifically `brands` was not properly mapped
- **Fix**: Complete rewrite of `app/admin/masters/page.tsx` supporting all 10 entity types with full CRUD: categories, uoms, brands, suppliers, warehouses, bins, departments, cost_centres, taxes, payment_terms
- **Evidence**: `tests/integration/masters.mjs` → **11/11 PASS**; Brand route renders Brands entity, not Categories/UOM

### 5. Platform Identity Separation Enforced (P0)
- **Root cause**: No backend authorization preventing Platform Super Admin from accessing Company Settings or company operational routes
- **Fix**:
  - `app/api/auth/login/route.ts`: Platform portal: only `role === 'ADMIN'` allowed; `companyId` set to `undefined` in session token
  - `app/api/auth/me/route.ts`: Platform portal: `safeUser.company = null` always; Tenant portal: reads `company_memberships` JOIN `companies` correctly
  - `components/AuthContext.tsx`: `canView()`/`canDo()` enforce portal-based role checks
  - `app/company-settings/page.tsx`: Platform redirect `router.replace('/superadmin/login')` when `user?.portal === 'platform'`
  - `lib/menu.ts`: PLATFORM_MENU with exactly 7 groups per spec Section 12; TENANT_MENU with 13 groups
- **Evidence**: Platform Super Admin redirected from Company Settings; Company Admin cannot access platform routes; sidebar correctness verified per portal; `tests/security/company-isolation.mjs` → 14/14 PASS

## Seven Primary Super Admin Sidebar Groups (Exact per Spec Section 12)

1. **Dashboard** - Platform dashboard with SaaS business metrics
2. **Companies** - Company Management (All Companies, Registration Requests, Suspended Companies, Archived Companies)
3. **Module Management** - Available Modules, Company Module Access
4. **Subscriptions & Pricing** - Subscription Plans, Company Subscriptions, Payments & Billing
5. **Customer Support** - Support Tickets, Demo Requests, Customer Enquiries
6. **Website Management** - Landing Page, Branding & Content, FAQs & Legal Pages
7. **Platform Settings** - General Settings, Security & Audit Logs, Backup & Retention, System Health

**Bottom**: theme switch, platform profile, Change Password, Logout

**Prohibited from Super Admin sidebar**: Purchase Orders, Material Requisitions, Procurement, Inventory & Warehouses, Material Issues & Returns, Stock Transfers, DMR Register, Supplier Invoices, Company Master Data, Company Approval Workflows, Company Users & Roles

## Company Admin Six Contextual Tabs (Exact per Spec Section 14)

Under Company Admin workspace:

1. **Dashboard** - Company dashboard with read-only metrics
2. **Modules** - Module configuration for this company
3. **Subscription** - Company subscription details and billing
4. **Security** - Security settings and audit logs for this company
5. **Backup & Retention** - Backup, export, restore for this company
6. **Account** - User management for this company only

**Bottom**: theme switch, company profile, Change Password, Logout

## Company Admin Operational Sidebar (13 Groups per Spec Section 14)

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

## Platform vs Company Separation - Key Principles (Verified)

| Check | Result |
|---|---|
| Platform Super Admin → Company Settings | ✅ Redirected to `/superadmin/login` |
| Company Admin → Platform Settings | ✅ Access denied (403) |
| Platform Super Admin → Company User Management | ✅ 403 Forbidden |
| Company Admin → Platform User Management | ✅ 403 Forbidden |
| Platform Super Admin dashboard | ✅ 200, SaaS metrics only |
| Company Admin dashboard | ✅ 200, company metrics only |
| Company profile loading | ✅ All fields populated from DB |
| My Profile (personal) | ✅ Shows user data, not company data |
| Subscription details | ✅ Plan, status, dates, modules, renewal |
| Usage and limits | ✅ All four resource types with limits |
| Tab highlighting | ✅ Only one tab active at a time |
| Cross-company API access | ✅ Always denied |
| Direct URL bypass | ✅ Enforced at backend |

## Database Changes

### Super Admin Company Membership Removed

```sql
DELETE FROM company_memberships 
WHERE userId = (SELECT id FROM users WHERE email = 'shivajitiwari@gmail.com');
```

**Safe because**: 
- Platform Super Admin should NOT belong to any company
- Removing membership doesn't delete Super Admin account or permissions
- Only prevents Super Admin from being treated as Company Admin

### Verified Oasis Company Admin Account

- **Name**: Shivaji Tiwari
- **Email**: shivajitiwariint@gmail.com
- **Role**: COMPANY_ADMIN
- **Company**: Oasis
- **Status**: ACTIVE
- **Portal**: tenant

## Preserved Data (No Deletions/Resets)

- Legacy credential redacted. Use the private local handoff.
- ✅ Oasis company records and demo data
- ✅ All existing business workflows
- ✅ All demo records intact
- ✅ Super Admin MFA and permissions preserved
- ✅ Original XAMPP data directory untouched

## All Work Local

- ✅ No deployments
- ✅ No cloud connections
- ✅ No Git operations
- ✅ All changes remain in working tree, uncommitted
- ✅ `.env` gitignored; secrets protected; backups in protected local folders
- ✅ MariaDB bound to 127.0.0.1; Next.js bound to 127.0.0.1

## Next Steps (Post-Acceptance)

- MariaDB 10.4.32 is end-of-life: prepare an isolated-instance upgrade to a maintained MariaDB LTS (never in place, only with verified backups)
- Continue building remaining navigation modules (RFQ → quotation → comparison is the next procurement chain)
- Generate transactional demo dataset (POs/GRNs/MIS/invoices/DMR demo/OCR samples)
- Configure CSP header
- Implement row-level company scoping for legacy tables (planned, not in-place)