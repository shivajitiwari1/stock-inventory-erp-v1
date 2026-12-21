# Super Admin Test Report

Date: 2026-12-21
Project: stock-inventory-erp-v1
Status: PARTIAL - API verified, browser flows pending

## Verified

- Separate platform login exists (`/super-admin/login`, `/api/platform/login`, MFA step) with its own session audience (`platform`) and cookie.
- Platform dashboard, billing and company-specific read-only dashboard APIs return 200 with real data.
- Module enable/disable flow: server requires the company code confirmation; verified 400 without/with wrong code and 200 with the correct code (notifications disable/inherit, state restored). Disabling a module with outstanding work is blocked with 409.
- Platform write session requires MFA-verified session; CSRF token required.
- Platform recovery cron endpoint exists and is secret-protected.
- Super Admin menu is the platform menu (`lib/platformMenu.ts`), separate from company operational modules.

## Not executed

Browser walkthrough of every Super Admin page, subscription/payment sandbox flows, password reset UI, archive/restore, backup download, audit log UI.
