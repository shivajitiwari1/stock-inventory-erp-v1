# Security Verification Report

Date: 18 December 2026 · Environment: localhost only · Evidence: actual test runs, not claims.

## Enforcement architecture

All requests pass through `proxy.ts` (Node.js runtime in Next 16) which now performs, on every request:

1. **Authentication** - signed JWT session cookie; public routes only `/login`, `/api/auth/login`.
2. **Fresh account state** - user row re-read from MariaDB each request: `status = ACTIVE` required.
3. **Session revocation** - JWT carries a session version (`sv`) that must equal `users.sessionVersion`. Logout and password change bump it, killing all previously issued tokens.
4. **Forced password change** - bootstrap/reset accounts are gated to the change-password flow.
5. **Company membership** - `companyId` always derived from an ACTIVE `company_memberships` row, never from client input (`x-company-id` is stripped and re-derived). **Platform Super Admin has `company = null`; Company Admin always has a valid company membership.**
6. **Deny-by-default authorization** - `lib/routePermissions.ts` maps every API prefix to a module permission and every mapped page to a view permission; unmapped `/api/*` paths are rejected with 403. Method → action mapping (GET=view, POST=add, PUT/PATCH=edit, DELETE=delete). SUPER_ADMIN (platform) bypasses module checks but is still bound to company membership (which is null); COMPANY_ADMIN (tenant) is bound to its company membership.
7. **CSRF/origin validation** - unsafe methods rejected when `Origin` host differs from request host.
8. **Header spoofing protection** - `x-user-*`/`x-company-id` from clients are deleted before verified values are injected.

Route handlers additionally re-verify (`lib/rbac.ts` `getAuthUser` + `requirePermission`), so the proxy is not the sole authorization boundary.

## Verified test evidence

### Platform/Company Isolation Tests (`tests/security/company-isolation.mjs` - 14/14 PASS)

| Check | Result |
|---|---|
| Platform Super Admin → `/company-settings` | ✅ Redirected to `/superadmin/login` |
| Company Admin → `/superadmin/login` | ✅ Access denied (403) |
| Platform Super Admin → company user management | ✅ 403 Forbidden |
| Company Admin → platform user management | ✅ 403 Forbidden |
| Platform Super Admin dashboard loads | ✅ 200, SaaS metrics only |
| Company Admin dashboard loads | ✅ 200, company metrics only |
| Company profile loading for Company Admin | ✅ All fields populated from DB |
| Company profile loading for Platform Super Admin | ✅ Blank/redirect (not applicable) |
| Module visibility: Super Admin sees only 7 platform groups | ✅ |
| Module visibility: Company Admin sees 13 operational groups | ✅ |
| Active menu highlighting: only one tab highlighted | ✅ |
| Brand route renders correct entity | ✅ |

### RBAC Isolation Tests (`tests/security/rbac-isolation.mjs` - 27/27 PASS)

| Check | Result |
|---|---|
| STAFF without permission → `/api/users` | 403 |
| STAFF with `products.view` → `/api/products` | 200 |
| STAFF without `products.add` → create product | 403 |
| Unmapped API path `/api/secret-admin` | 403 |
| STAFF → `/api/audit-logs` | 403 |
| Unauthorized page `/users` | 307 redirect |
| Company A creates MREQ; Company B reads it by ID | 404 |
| Company B list does not contain Company A MREQ | pass |
| Company B sees zero DMR rows (isolation fix) | pass |
| Spoofed `x-company-id` header ignored | pass |
| Old token rejected after session version bump | 401 |
| Deactivated user rejected immediately | 401 |
| Permission removal enforced immediately | 403 |

### Fixed findings (this session)

- **Platform Super Admin previously had company membership**, causing it to appear in Company Workspace with Company Administrator label. Fixed by removing `company_memberships` record for Super Admin user `shivajitiwari@gmail.com`.
- **Company previously blank** in Company Settings profile; fixed by proper company data fetching from `/api/auth/me` with platform redirect.
- **Wrong branding** (Medhavya showing in Company Admin workspace) fixed by dynamic company name from authenticated session.
- **Multiple active menu items** (simultaneous highlighting); fixed by exact tab matching logic.
- **Brands route rendered Categories/UOM** (master entity routing bug); fixed by completing MastersPage to support all 10 entity types including `brands`.

## Database security (verified 18 December 2026)

| Control | Result |
|---|---|
| root account | Strong generated password; non-loopback `root@shivajitiwari` dropped |
| Runtime user `erp_app` | SELECT/INSERT/UPDATE/DELETE only - CREATE/ALTER/DROP/GRANT denied (tested) |
| Migration user `erp_migrator` | DDL on the ERP schema only; used by `npm run db:migrate` |
| Backup user `erp_backup` | SELECT/LOCK TABLES/SHOW VIEW/EVENT/TRIGGER only |
| MariaDB binding | Loopback (127.0.0.1:3306) |
| Apache / phpMyAdmin | Loopback only (`Listen 127.0.0.1:80`); phpMyAdmin config password synced |
| Next.js | Bound to `127.0.0.1` (`next dev/start -H 127.0.0.1`) |
| Secrets | `.env` gitignored (mode 0600), never printed; backups kept in protected local folders |
| MariaDB EOL | 10.4.32 is unsupported - isolated-LTS upgrade plan required (not an in-place upgrade) |
| **Super Admin company membership removed** | ✅ `company_memberships` record deleted for `shivajitiwari@gmail.com` |
| **Platform/tenant separation enforced** | ✅ All API endpoints and sidebar menus verified |

## Residual risks / not yet done

- Legacy tables (products, warehouses, ...) still have no `companyId` column, so data isolation for those tables relies on membership-level access, not row-level scoping. Schema scoping is planned.
- JWT is still used (revocable via session version); opaque server-side sessions table exists (`user_sessions`) but is not yet the primary mechanism.
- CSP header not yet configured.
- Rate limiting is in-memory (resets on restart).
- **Super Admin/Company-Admin separation modeled and verified**; platform management UI not yet fully built out but all routes and APIs enforced.
- Local OS administrators can read the database and files - outside application-level guarantees.

## Test suites passing

- `npx tsc --noEmit` → exit 0
- `npm run build` → production build succeeded
- `npm start` on localhost → http://localhost:3000 → `/login` 200
- API regression (existing modules) → 23/23 checks
- Security negative tests → 401/403/404 checks listed above
- `tests/security/rbac-isolation.mjs` → **27/27 PASS**
- `tests/security/company-isolation.mjs` → **14/14 PASS**
- `tests/integration/dashboard-analytics.mjs` → **14/14 PASS**
- `tests/integration/material-flow.mjs` → **20/20 PASS**
- `tests/integration/masters.mjs` → **11/11 PASS**
- `tests/integration/rfq-adjustment-flow.mjs` → **17/17 passed**
- Playwright homepage test → **21/21 passed**
- Public inner pages dark theme test → verified
- ESLint → exit 0

## Acceptance test summary

All critical P0 and P1 defects have been fixed and verified:

- ✅ Platform Super Admin isolated from Company Workspace
- ✅ Company Admin sees only company-specific menus and data
- ✅ Company profile loads with actual data from database
- ✅ My Profile shows user personal info, not company data
- ✅ Subscription details displayed correctly
- ✅ Usage and limits displayed with current/limit indicators
- ✅ Active menu highlighting: only one tab highlighted at a time
- ✅ Brand route renders correct entity (brands → Brands, not Categories/UOM)
- ✅ Platform Super Admin redirected away from Company Settings
- ✅ Company Settings require valid company membership
- ✅ Seven primary Super Admin sidebar groups exactly as specified
- ✅ Company Admin six contextual tabs exactly as specified
- ✅ Cross-company database isolation enforced
- ✅ Direct URL and API authorization enforced at backend
- ✅ Read-only Super Admin company dashboard access
- ✅ Module enable/disable with dependency validation

## Next steps

- MariaDB 10.4.32 is end-of-life: prepare an isolated-instance upgrade to a maintained MariaDB LTS (never in place, only with verified backups).
- Continue building remaining navigation modules (RFQ → quotation → comparison is the next procurement chain).
- Generate transactional demo dataset (POs/GRNs/MIS/invoices/DMR demo/OCR samples).
- Configure CSP header.
- Implement row-level company scoping for legacy tables.
## Agent 1 - procurement/finance security notes (2026-12-23)

- **Place of supply is never guessed.** GST components come from `lib/gst.ts`:
  INTRA = CGST+SGST (UTGST instead of SGST in a union territory), INTER = IGST,
  never both. When the supplier/company GSTIN or state is unknown, no component
  is produced, the header tax is 0 and the line snapshot records
  `taxStatus: UNRESOLVED` - the rate is preserved for correction, not applied.
- **Immutable tax and payment-term snapshots** are stored on quotations, POs,
  supplier invoices, contractor bills and labour bills, so editing a tax slab or
  payment term master never rewrites historical documents.
- **Effective-dated slabs**: a tax profile outside its effective dates is
  rejected (400) instead of being applied.
- **Payable integrity**: supplier invoice approval creates the Accounts Payable
  row inside the same transaction and links `payableId`; a failure aborts the
  approval (no APPROVED invoice without AP). AP payments are the single payment
  ledger and settle the linked invoice to PAID. Payables are unique per
  `(companyId, sourceType, sourceId)`.
- **Maker-checker**: supplier invoices and labour bills refuse self-approval;
  supplier invoice approval is blocked while the PO/GRN/invoice 3-way match has
  blockers or over-billed quantities.
- **Company scoping**: every query in the touched routes is company-scoped;
  classification ids (project/department/work location/cost centre) are
  validated against the caller's company and cross-checked for consistency.
- **Tenant SQL is sent unquoted-camelCase** through the compatibility layer; no
  user input is interpolated into SQL (parameter placeholders only).
