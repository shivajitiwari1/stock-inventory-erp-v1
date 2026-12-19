# PENDING FEATURES (Phase 0/1)

**Date:** 2026-12-19  
**Project:** Medhavya Stock Inventory ERP SaaS  

## 1. Missing Features

- Procurement: PR/RFQ/PO, gate entry, GRN, quality inspection, material requisition/issue/return/consumption.
- Gate entry flow.
- GRN processing.
- Quality inspection workflow.
- Material reservation consumption tracking.
- Transfer upgrade with in-transit stock.
- Purchase return handling.
- Counts/adjustments and scrap management.
- Supplier invoice matching.
- Approval engine for company actions.
- Document sequences/delivery.
- Notification worker.
- PDF/Excel export of reports.
- Contractor consumption reporting.
- Fraud detection / alerts.

## 2. Prioritized Fix Plan

| Priority | Feature | Effort |
|---|---|---|
| P0 | Brands/Categories/UOM routing fix | High |
| P0 | Multiple active sidebar links bug | High |
| P0 | Blank company profile defaults populated | Medium |
| P1 | Module separation logic review | Medium |
| P1 | Empty/hardcoded dashboard rows explicitness | Low |
| P2 | Playwright e2e test suite | High |
| P2 | Full build/test pyramid execution | Medium |
| P3 | Missing route files (e.g., `/api/cost-protection`, `/admin/masters?entity=financial_years`) | Low |

## 3. Constraints

- No rewrites; preserve existing Next.js App Router, React, TypeScript, Tailwind, MariaDB.
- Do not deploy to Vercel/AWS/GitHub push or cloud DB.
- All changes local only; no secrets printed.

---

*All findings based on code inspection.*
