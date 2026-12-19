# COMPANY ADMIN AUDIT (Phase 0/1)

**Date:** 2026-12-19  
**Project:** Medhavya Stock Inventory ERP SaaS  

## 1. Company Admin Scope

Company Admin = business operations panel for a specific tenant (`tenantActor(r)` restricts to `tenant` portal). Super Admin cannot manage company records.

## 2. Sidebar Groups (7 primary)

1. **Dashboard** — `/dashboard`
2. **Companies** — All Companies; Registration Requests; Suspended; Archived
3. **Module Management** — Available Modules; Company Module Access
4. **Subscriptions & Pricing** — Subscription Plans; Subscriptions; Payments/Billing
5. **Customer Support** — Tickets; Demos; Enquiries
6. **Website Management** — Landing Page; Branding/Creative; FAQs/Legal Pages
7. **Platform Settings** — General; Security/Audit Logs; Backup/Retention; System Health

Bottom nav: Platform profile, Theme switch, Change Password, Logout.

## 3. Restrictions Verified

- **No access to platform admin**: `/super-admin/*` hidden from tenants.
- **No cross-company data leakage**: routes and tenant resolver enforce `companyId`.
- **No impersonation**: company users can't create/destroy platform principals or modify platform tables.
- **No exposure of company transactions**: dashboard read-only; no mutation actions in company tabs.
- **No default fallback company**: requires authenticated tenant context.

## 4. Key UI Issues Found (Open Defects)

- Platform Super Admin appears on Company Master Data / User Management with "Company Administrator" role label → needs investigation.
- Brands URL renders Categories/UOM instead of brands list → routing fix pending.
- Multiple active sidebar links → state bug pending.
- Blank company profile fields → seed not fully populated yet.
- Module enable/disable logic may not be scoped per company/plan → review needed.

## 5. Verification Steps Needed

- Confirm super admin sees only platform routes.
- Verify Brands/Categories/UOM route mapping.
- Check company profile defaults after db:seed.
- Run full build/test pyramid (none automated).

---

*All findings based on local code inspection, HTTP probes, and safe read-only DB queries. No secrets or passwords included.*
