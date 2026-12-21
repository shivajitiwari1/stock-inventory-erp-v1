# Company Admin Test Report

Date: 2026-12-21
Project: stock-inventory-erp-v1
Status: PARTIAL - company APIs verified, browser flows pending

## Verified

- Company login/session resolution (tenant audience) and company-scoped queries.
- Dashboard data source (company-scoped inventory/ledger) with reconciled totals.
- Mandatory inventory/issue/return scenario: 21 passed, 0 failed (see INVENTORY_TEST_REPORT.md).
- DMR reconciliation + mapping for the Acme tenant.
- OCR upload, automatic processing, persistence and retry for the Acme tenant.
- Document upload/download, signed URL, cross-company denial.
- Users/roles administration exists with permission checks (`can`/`requirePermission`); restricted-role denial not browser-tested.

## Not executed

Full browser matrix for masters CRUD, users/roles, settings, subscription/usage, support, notifications, reports/exports.
