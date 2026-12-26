# Live Website Test Results (2026-12-26)

## Test Environment
- **URL**: https://stock-inventory-erp-v1.vercel.app
- **Browser**: Chromium (headless, Playwright)
- **Login**: company admin (shivajitiwariint@gmail.com / [redacted])
- **Date**: 2026-12-26

## Page Navigation Test Results

| Page | H1 | Server Error | Access Denied |
|------|----|----|---------------|
| /dashboard | Dashboard | No | No |
| /inventory | Inventory Management | No | No |
| /products | Product Management | No | No |
| /warehouses | Warehouses | No | No |
| /stock-issues | Material Issues (MIS) | No | No |
| /material-return | (none) | No | No |
| /purchase-orders | Access Denied | No | YES |
| /grn | Goods Receipt Notes | No | No |
| /rfq | Request for Quotation (RFQ) | No | No |
| /quotations | Supplier Quotations | No | No |
| /dmr/mapping | MRN / GRN Mapping | No | No |
| /ocr | OCR Document Processing | No | No |
| /reports | Inventory Reports | No | No |
| /users | User Management | No | No |
| /notifications | Notifications | No | No |
| /supplier-invoices | Supplier Invoices | No | No |
| /pr | Purchase Requisitions | No | No |
| /gate-entry | Gate Entry | No | No |
| /work-orders | Work Orders & Contractor Bills | No | No |
| /payables | Accounts Payable | No | No |
| /contractors | Contractors & Workers | No | No |
| /labour-billing | Labour Billing | No | No |

## Console Errors
- Count: 0
## 5xx Server Errors
- Count: 0

## Detailed Test: /supplier-invoices
- Title "Supplier Invoices" visible: YES
- "New Invoice" button visible: YES
- Table count: 1
- Table rows (invoices): 8
- Filter selects: 3
- Console errors: 0
- 5xx server errors: 0

## Print Fix Verification (live)
- Reloaded /dmr 3 times
- `window.print` was NOT called (printCalled: false) ✅
- No automatic print dialog on page refresh

## Access Denied Verification (live)
- Navigated to /purchase-orders (module not enabled for test company)
- Access Denied page displayed: "Access Denied / You do not have sufficient permissions to access this page. Please contact your administrator. / You were attempting to access:/purchase-orders"

## Notes
- /purchase-orders shows Access Denied - the test company lacks the purchase-orders module entitlement.
- /material-return has no H1 but no server error.
- All other pages loaded without "Internal server error" or access denied.
