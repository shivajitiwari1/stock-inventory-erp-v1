# PRIORITIZED FIX PLAN (Phase 0/1)

**Date:** 2026-12-19  
**Project:** Medhavya Stock Inventory ERP SaaS  

## 1. Critical Security & Data Integrity

- [ ] Verify Brands/Categories/UOM routing fix.
- [ ] Investigate multiple active sidebar links state bug.
- [ ] Confirm company profile defaults populated after seed.
- [ ] Run full build/test pyramid before production deploy.
- [ ] Resolve missing defects: procurement, gate entry, GRN, quality inspection, transfers, supplier invoices, approvals, notifications, contractor consumption.
- [ ] Add Playwright e2e tests.
- [ ] Fix lint warnings (`require()` imports in `simulate-erp.js`).

## 2. High Priority (P0)

- Brands/Categories/UOM routing.
- Multiple active sidebar links.
- Blank company profile fields.
- Module separation logic review.
- Missing route files for cost-protection, admin/masters?entity=financial_years, etc.

## 3. Medium Priority (P1)

- Empty/hardcoded dashboard rows explicitness.
- Company profile default values populated.

## 4. Low Priority (P3)

- Missing Playwright e2e suite.
- Full test pyramid execution.

## 5. Nice-to-Have (P2)

- PDF/Excel export of reports.
- Notification worker.
- Contractor consumption reporting.

---

*All findings based on local code inspection and HTTP probes.*
