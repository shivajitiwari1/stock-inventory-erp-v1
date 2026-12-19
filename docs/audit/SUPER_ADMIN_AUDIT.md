# SUPER ADMIN AUDIT (Phase 0/1)

**Date:** 2026-12-19  
**Project:** Medhavya Stock Inventory ERP SaaS  

## 1. Purpose & Authority

Super Admin is the **SaaS Owner Control Panel**. Company Admin = business operations panel. Super Admin must NOT see company operational menus (procurement, PO, GRN, MRN, inventory, material issues, DMR register, transactions). Platform login leads to platform dashboard; tenant login to authorized company dashboard.

## 2. Routes & Navigation

| Route | Behavior |
|---|---|
| `/super-admin/login` | MFA/TOTP recovery, separate from tenant login |
| `/super-admin/dashboard` | KPI cards + charts (pie/bar) |
| `/super-admin/companies/<id>` | Tabs: Overview, Dashboard, Modules, Subscription, Security, Backup & Retention |
| `/super-admin/companies/<id>/modules` | Row buttons edit module override |
| `/super-admin/companies/<id>/subscriptions` | Plan assign/renew/cancel, payment verification |
| `/super-admin/companies/<id>/security` | **Reset administrator password** button → modal form |
| `/super-admin/settings`, `/health`, `/profile`, `/password` | Config, health, profile, change password |

Bottom nav: theme switch, Profile, Change Password, Logout.

## 3. Design Improvements Made

- Redesigned dark navy/blue/purple gradient theme (`app/super-admin/platform.css`).
- Added status badges, date formatting, INR currency display.
- Improved sidebar collapse/expand, breadcrumbs, mobile drawer.
- Login page uses `next/link`.
- CSV export of visible columns per page.
- Charts added via Recharts pie/bar for company status, operations, OCR pages, storage usage, renewals.
- Fixed mojibake characters in strings.
- Lint/type fixes applied.

## 4. Functionality Improvements

- Root redirects: `/super-admin` → `/super-admin/dashboard`, legacy `/superadmin/*` → `/super-admin/dashboard`.
- Better error handling and loading states.
- Confirmation only required for destructive actions.
- CSV export now shows only permitted columns.
- Mobile responsive layout.

## 5. Security Enhancements

- Separate platform session audience, distinct cookies, MFA enforced.
- Session revocation on logout/reset/deactivation/suspend/cancelArchive.
- Rate limiting on actions and API.
- CSP headers, X-Frame-Options DENY, Referrer-Policy strict-origin.
- No secrets exposed; tokens hashed at rest.

## 6. Known Issues / Open Defects

- Platform Super Admin appearing in Company UI with Company Administrator role label (UI fix pending).
- Brands route displays Categories/UOM (routing fix pending).
- Multiple active sidebar links (state bug pending).
- Blank company profile fields (data migration gap).
- Module access separation logic needs review.
- Empty/hardcoded dashboard rows (explicit "No records" states present).

## 7. Tests

- Compile: tsc ✅
- Lint: eslint ✅
- Build: next build (not run)
- Integration tests exist but not executed.

## 8. Production Readiness

**Conditionally Ready** — fixes needed:
- Verify Brands/Categories/UOM routing.
- Investigate multiple active sidebar links.
- Confirm company profile defaults populated.
- Run full build/test pyramid.
- Resolve missing defects (procurement, gate entry, GRN, quality inspection, transfers, invoices, approvals, notifications, contractor consumption).
- Add Playwright e2e tests.
- Fix lint warnings.

**Not ready** until above resolved and local production deploy performed. High-risk security gates must pass first.

---

*All findings based on local code inspection, HTTP probes, and safe read-only DB queries. No secrets or passwords included.*
