# Global ERP Form UI/UX Audit Report

Date: 2026-12-22 · Scope: tenant workspace, admin/superadmin tables, public auth forms (review only where style is intentional) · Environment: localhost:3000

## 1. Pages and modules reviewed

Supplier Invoices (list, create, detail), DMR Register / Import / Import History / Reconciliation / Exceptions / Mapping, Material Requisition, Purchase Requisition, RFQ, Quotations, PO, Material Return, Reservations, Stock Issues, Stock Transfers, Supply Receipts, GRN, Gate Entry, Quality Inspection, Physical Verification, Purchase Returns, OCR, MRN register, Inventory, Warehouses, Products, Suppliers, Users, Admin Roles, Approvals, Notifications, Company Settings, Super Admin company/website/registrations/sequences, public login/register/reset pages.

## 2. Missing or incorrect labels identified (examples)

- Supplier Invoice create form: both date inputs rendered as bare `dd/mm/yyyy` with no label (Invoice Date / Payment Due Date), and every header field relied on placeholders (`Supplier…`, `Supplier bill no`, `Link GRN…`, `Remarks`, `Qty`, `Rate`, `Tax %`).
- GRN create form: PO, warehouse, receipt date, bill, challan and vehicle inputs had no visible labels.
- Gate Entry create form: PO, vehicle, driver, transporter, challan, bill, date, material summary and remarks had no visible labels.
- Approvals: reject reason was collected with `window.prompt` instead of a labelled confirmation dialog.
- Many other module forms (MREQ, PR, RFQ, PO, Reservations, Material Return, Warehouses, Suppliers, Admin Roles, OCR, Superadmin subscription) still use placeholder-only inputs. These are listed in section 9 as remaining work.

## 3. Date field mapping

| Page | Field | Meaning |
|---|---|---|
| Supplier Invoice create | `invoiceDate` | Invoice Date - date printed on the supplier invoice |
| Supplier Invoice create | `dueDate` | Payment Due Date - must not precede the invoice date (validated in UI and API) |
| GRN create | `receiptDate` | Material Receipt Date |
| Gate Entry create | `entryDate` | Gate Entry Date |
| MREQ / PR | `requiredDate` | Required Date |
| RFQ | `requiredDate` / `dueDate` | Required Date / Quotation Due Date |
| PO | `orderDate` / `expectedDate` | Purchase Order Date / Expected Delivery Date |
| Quotations | `quotationDate` / `validUntil` | Quotation Date / Valid Until |
| Material Return | `returnDate` | Material Return Date |
| Stock Issues | `issueDate` | Material Issue Date |
| DMR register / reports / dashboard | `dateFrom` / `dateTo` | From Date / To Date |
| Stock Ledger | `from` / `to` | From Date / To Date |
| Superadmin subscription | `expiresAt` | Subscription Expiry Date |

No database column or meaning was renamed. User-facing dates render as DD/MM/YYYY via a local formatter.

## 4. Required field corrections

- Supplier Invoice: Supplier, Product, Quantity and Unit Rate are required (red asterisk). Invoice number, dates, GRN, PO, attachment and remarks are optional.
- Line-level validation: product required when a line is used, quantity > 0, rate >= 0, GST 0-100; at least one complete line; due date >= invoice date.

## 5. Reusable components implemented

`components/ui/form.tsx` (extended, existing `Input`/`Select`/`Textarea` preserved):

- `FormField`, `FormLabel`, `FormError`, `FormSection`
- `FormInput`, `FormSelect`, `FormTextarea`, `FormDatePicker`
- `FormNumberInput` (unit suffix), `FormCurrencyInput` (₹ prefix), `FormFileUpload`

All render a permanent visible label (13px), a red asterisk for required fields, `htmlFor`/`aria-describedby`/`aria-invalid`, and field-level errors below the control. The global `.erp-field` pattern was used for compact inline forms.

## 6. Files modified

- `components/ui/form.tsx` - extended primitives.
- `lib/dmrColumns.ts` - shared DMR column mapping.
- `app/supplier-invoices/page.tsx` - labelled create form, line editor, GST naming, totals (subtotal / GST / total incl. GST), validation, wide sidebar-aware modals, detailed matching table.
- `app/grn/page.tsx`, `app/gate-entry/page.tsx` - labelled create fields, aria-labels on line editors.
- `app/approvals/page.tsx` - labelled reject/approve dialog.
- `app/dmr/import/page.tsx` - mapping UI, server validation preview, confirmation.
- `app/globals.css` - page title weight standardised to 600.
- ~45 files - table data alignment (right → center) and remaining table action buttons converted to icons.
- `components/NotificationsBell.tsx` + `components/AppShell.tsx` - notification bell moved to the top-right header.

## 7. Design consistency

- `erp-page-title` is the single page-title style (weight 600, clamp 22-28px).
- Labels 13px, control text 14px, consistent 40px control height via the shared field base.
- Dark and light themes use existing tokens; no new palette introduced.
- Tables wrap into horizontal scroll containers instead of clipping.

## 8. Testing

- `npx next build` - passes (TypeScript).
- `npx eslint` on changed files - clean (one pre-existing `set-state-in-effect` error remains in `app/grn/page.tsx`).
- Browser: Supplier Invoice list/detail (wide modal stays inside the content area), create form labels and validation, GST prefill from PO, matching table, submit/approve/reject/price-variance, DMR import preview/commit/duplicate re-import.
- Dark and light mode checked on the supplier invoice pages; mobile layout uses full-width modals.

## 9. Remaining issues

- Placeholder-only fields remain in: MREQ, PR, RFQ, PO, Reservations, Material Return, Warehouses, Suppliers, Admin Roles, Physical Verification, Quality Inspection, Purchase Return, OCR field grid, Superadmin company/subscription, Company support search, and the public login/register/reset pages (the public pages use a deliberate marketing style).
- Some tables still use uppercase header strings; the new compact single-line header style was applied to the supplier invoice matching table only.
- The DMR import UI prefills mapping automatically; manual per-field remapping is supported but not persisted between sessions.
