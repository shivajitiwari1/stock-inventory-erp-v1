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
- New Supplier Invoice modal: opened on click
- Table count: 1
- Table rows (invoices): 8
- Filter selects: 3
- Console errors: 0
- 5xx server errors: 0

## Supplier Invoices Validation Test
- Opened New Invoice modal
- Clicked "Create Invoice" with empty form
- Validation errors shown: "Select a supplier", "Add at least one line"
- No console errors

## Print Fix Verification (live)
- Reloaded /dmr 3 times
- `window.print` was NOT called (printCalled: false) âœ…
- No automatic print dialog on page refresh

## Access Denied Verification (live)
- Navigated to /purchase-orders (module not enabled for test company)
- Access Denied page displayed: "Access Denied / You do not have sufficient permissions to access this page. Please contact your administrator. / You were attempting to access:/purchase-orders"

## Notes
- /purchase-orders shows Access Denied - the test company lacks the purchase-orders module entitlement.
- /material-return has no H1 but no server error.
- All other pages loaded without "Internal server error" or access denied.


## Supplier Invoices - Detailed Functional Tests (Live, 2026-12-26)
| Test | Result | Evidence |
|---|---|---|
| Open /supplier-invoices | PASS | Page loaded, H1 "Supplier Invoices", table 1, 8 rows initially |
| New Invoice modal opens | PASS | Clicked "New Invoice" -> modal "New Supplier Invoice" visible |
| Validation: empty submit | PASS | Errors shown: "Select a supplier", "Add at least one line" |
| Create invoice (draft) | PASS | Selected supplier + product, qty 1, rate 100; clicked Create Invoice; message "Created SI-00021 Â· total â‚¹100"; modal closed |
| Persistence after create | PASS | Reloaded list: 9 rows; SI-00021 present |
| Filter by status DRAFT | PASS | 5 rows shown; SI-00021 present |
| Search by invoice number | PASS | Search "SI-00021" -> 1 row shown |
| View detail (SI-00021) | PASS | View opened; SI-00021 visible; Submit/Upload File/Capture Photo actions available |
| Submit draft (DRAFT->SUBMITTED) | PASS | Clicked Submit; status changed to SUBMITTED (confirmed on page) |
| Approve from detail | BLOCKED | Approve button not shown for this user on detail view |
| My Approvals page | BLOCKED | /my-approvals shows Access Denied for this company admin user |
| Print/export/delete | NOT TESTED | Not executed in this pass |

## Console/Server Errors (this pass)
- Console errors: 0
- 5xx server errors: 0


## Additional Live Checks (2026-12-26)
| Test | Result | Evidence |
|---|---|---|
| Mobile (390x844) login | PASS | Login page rendered; sign-in successful; redirected to /dashboard |
| Mobile dashboard load | PASS | Dashboard content visible; no Internal server error |
| Unauthenticated /super-admin access | PASS | Redirected to /super-admin/login |


## Supplier Invoices - Additional Functional Tests (Live, 2026-12-26)
| Test | Result | Evidence |
|---|---|---|
| GST/total calculation (new modal) | PASS | qty=2, rate=100, GST=18% => body shows 236 (expected 236.00); no console errors |
| Edit draft (SI-00020) | NOT AVAILABLE | No Edit button visible on draft detail; only Submit/Upload File/Capture Photo actions |
| Export/Print buttons (list) | NOT FOUND | No Export/Print/Download buttons detected on Supplier Invoices list page |
| Attachment upload (SI-00020) | PARTIAL | "Upload File" opened file chooser; file selected; page contains "attachment" text post-action; filename not confirmed in UI text capture |
| Camera capture | BLOCKED | "Capture Photo" button present but headless browser has no camera; UI presence confirmed only |

## Batch Module Smoke+Actions (Live, 2026-12-26)
| Path | H1 | Server Error | Access Denied | Tables | Key actions detected |
|---|---|---|---|---|---|
| /dashboard | Dashboard | No | No | 1 | - |
| /inventory | Inventory Management | No | No | 1 | Export XLS |
| /products | Product Management | No | No | 1 | Add Product |
| /warehouses | Warehouses | No | No | 1 | Add Warehouse |
| /stock-issues | Material Issues (MIS) | No | No | 1 | - |
| /material-return | (none) | No | No | 0 | - |
| /pr | Purchase Requisitions | No | No | 1 | New Requisition |
| /gate-entry | Gate Entry | No | No | 1 | New Gate Entry |
| /grn | Goods Receipt Notes | No | No | 1 | New GRN |
| /rfq | Request for Quotation (RFQ) | No | No | 1 | New RFQ |
| /quotations | Supplier Quotations | No | No | 1 | New Quotation |
| /reports | Inventory Reports | No | No | 1 | - |
| /users | User Management | No | No | 1 | Add User |
| /notifications | Notifications | No | No | 1 | - |
| /work-orders | Work Orders & Contractor Bills | No | No | 1 | New Work Order |
| /payables | Accounts Payable | No | No | 1 | New Bill |
| /contractors | Contractors & Workers | No | No | 1 | Add Contractor |
| /labour-billing | Labour Billing | No | No | 1 | New Labour Bill |
| /suppliers | Suppliers | No | No | 1 | Add Supplier |
| /settings | Access Denied | No | YES | 0 | - |

## Modal Open Checks (Live, 2026-12-26)
| Page | Button | Result |
|---|---|---|
| /suppliers | Add Supplier | PASS (modal opened) |
| /warehouses | Add Warehouse | PASS (modal opened) |
| /pr | New Requisition | PASS (modal opened) |
| /grn | New GRN | PASS (modal opened) |
| /products | Add Product | NOT CONFIRMED (button not matched by exact selector in this pass) |

## Console/Server Errors (batch)
- Page errors: 0
- 5xx server errors: 0 observed


## Supplier Invoices - More Validations (Live, 2026-12-26)
| Test | Result | Evidence |
|---|---|---|
| Duplicate supplier invoice number | PASS (blocked) | Entered existing number "QA-UAT-SI-20261226-RETEST-GST"; save blocked; message: "Invoice number QA-UAT-SI-20261226-RETEST-GST is already used by SI-00020"; no invoice created |
| Zero/negative qty & rate | PASS (blocked) | qty=0, rate=-5 => validation blocked save; no invoice created |
| Detail action scan (SI-00020) | INFO | No print/export/download/delete/edit/attachment-link buttons found in detail modal; Upload File/Capture Photo present |



## DMR Register - Functional Tests (Live, 2026-12-26)
| Test | Result | Evidence |
|---|---|---|
| Open /dmr | PASS | H1 "DMR Register", table 1, 2 rows, filters present |
| New DMR Entry modal opens | PASS | Modal opened; visible inputs 32, selects 13 |
| View DMR entry | PASS | Clicked View; detail opened showing DMR-001; Print visible |
| Imported History (Excel) tab | PASS | Tab switched; no server error |
| Export Excel button | NOT CONFIRMED | Button present/clicked; no Playwright download event captured (may be client-side) |
| Export PDF button | NOT CONFIRMED | Button present/clicked; no Playwright download event captured (may be client-side) |


## Suppliers - Functional Test (Live, 2026-12-26)
| Test | Result | Evidence |
|---|---|---|
| Open /suppliers | PASS | H1 "Suppliers", table present, Add Supplier button |
| Add Supplier modal opens | PASS | Modal opened; fields visible (Name/Email/Phone/City/Country/State/Postal/GST/PAN/Address) |
| Create supplier | PASS | Created "QA Auto Supplier 20261226" (email/phone/GST/PAN filled); saved; name visible on list after save; no server error; 0 page errors |

## Warehouses - Functional Test (Live, 2026-12-26)
| Test | Result | Evidence |
|---|---|---|
| Open /warehouses | PASS | H1 "Warehouses", table present, Add Warehouse button |
| Add Warehouse modal opens | PASS | Modal opened; fields include Warehouse Name/Code/Location/Manager/Capacity/Address etc. |
| Create warehouse attempt | FAIL/NEEDS INVESTIGATION | Filled name/code/location/manager and selected dropdowns; clicked Add Warehouse; modal closed but "QA Auto Warehouse 20261226" not found in list/search after save (0 matching rows). No server error shown. Possible silent validation or missing required field. |

## Products - Functional Test (Live, 2026-12-26)
| Test | Result | Evidence |
|---|---|---|
| Open /products | PASS | H1 "Product Management", table present, Add Product button |
| Add Product modal opens | PASS | Modal opened; fields for name/category/type/tax/hsn/price/unit/description |
| Create product | PASS | Created "QA Auto Product 20261226" (qty/rate/hsn filled, selects chosen); saved; name visible on list; no server error |

## Warehouses - Note
- Create attempt did not persist (see earlier entry) â€” needs investigation (possible missing required field/validation).

## Warehouses - Root Cause (Live, 2026-12-27)
| Test | Result | Evidence |
|---|---|---|
| Create warehouse API response | CONFIRMED BUG (live UX) | POST /api/warehouses returned 409 {"error":"Plan limit reached"}; modal closed silently; no error shown to user. |
| Local source status | FIX PRESENT LOCALLY (needs deploy) | app/warehouses/page.tsx shows saveError state + error rendering on non-ok response; live deployed behavior differs (silent close). Deployment required to verify fix on live. |

## Purchase Requisitions (PR) - Functional Test (Live, 2026-12-27)
| Test | Result | Evidence |
|---|---|---|
| Open /pr | PASS | H1 "Purchase Requisitions", table present, New Requisition button |
| New Requisition modal opens | PASS | Fields visible (project/date/purpose/product/qty/est rate), Create Draft button |
| Create PR draft | PASS | Filled project+purpose+product+qty+rate; POST /api/pr => 201 {"docNo":"PR-00010"}; modal closed; PR-00010 visible in list |

## Gate Entry - Functional Test (Live, 2026-12-27)
| Test | Result | Evidence |
|---|---|---|
| Open /gate-entry | PASS | H1 "Gate Entry", table present, New Gate Entry button |
| New Gate Entry modal opens | PASS | Fields visible (project/supplier/vehicle/driver/transporter/challan/bill/date/material/remarks) |
| Create gate entry | PASS | POST /api/gate-entries => 201 {"docNo":"GE-00001","vehicleNo":"GJ01QA1234"...}; GE-00001 visible in list; no server error |

## GRN - Functional Test (Live, 2026-12-27)
| Test | Result | Evidence |
|---|---|---|
| Open /grn | PASS | H1 "Goods Receipt Notes", table present, New GRN button |
| New GRN modal opens | PASS | Fields visible (project/supplier/PO/date/bill/challan/vehicle) + Create Draft |
| Create GRN without line items | PASS (validation) / UX ISSUE | POST /api/grn => 400 {"error":"Provide 1-100 line items"}; modal remained open but no visible error message shown to user (silent API error) |

## RFQ - Functional Test (Live, 2026-12-27)
| Test | Result | Evidence |
|---|---|---|
| Open /rfq | PASS | H1 "Request for Quotation (RFQ)", table, New RFQ button |
| New RFQ modal opens | PASS | Modal opened |
| Create RFQ without items/PR lines | PASS (validation) / UX ISSUE | POST /api/rfqs => 400 {"error":"Provide items or a PR with lines"}; no visible error message captured (same silent-API-error pattern) |

## Reports / Users - Functional Tests (Live, 2026-12-27)
| Test | Result | Evidence |
|---|---|---|
| Open /reports | PASS | H1 "Inventory Reports"; selects=1; no export/download buttons detected |
| Open /users | PASS | H1 "User Management"; 6 rows |
| Add User modal opens | PASS | Fields visible (name/email/role/warehouse/password/confirm) |
| Create user attempt | NOT CONFIRMED | Filled form and clicked Add User; no POST /api/* captured; name appeared in page text but may be from open form (inconclusive) |

## GRN / Quotations / Contractors - Probes (Live, 2026-12-27)
| Test | Result | Evidence |
|---|---|---|
| GRN full form probe | BLOCKED (prereq) | After selecting project, PO dropdown showed "Against PO..." with no selectable PO; no line-item inputs/buttons visible; cannot complete GRN without PO/lines. |
| Quotation create attempt | PASS (validation) / BLOCKED (prereq) | Modal opened; POST /api/quotations => 400 {"error":"Provide 1-100 line items"}; needs RFQ/items context. |
| Contractor create attempt | NOT CONFIRMED | Add Contractor modal opened (many fields, mostly no placeholders). Fill attempt did not trigger POST /api/*; likely client-side validation; not saved. |

## Work Orders - Probe (Live, 2026-12-27)
| Test | Result | Evidence |
|---|---|---|
| Open /work-orders | PASS | H1 "Work Orders & Contractor Bills", New Work Order button |
| New Work Order modal opens | PASS | Fields visible (date/project/contractor/description/UOM/qty/rate, Add line) |
| Create work order attempt | NOT CONFIRMED | Filled description/qty/rate and selected dropdowns generically; no POST /api/* captured; no success/error visible |

## DMR Mapping - Functional Test (Live, 2026-12-27)
| Test | Result | Evidence |
|---|---|---|
| Open /dmr/mapping | PASS | H1 "MRN / GRN Mapping", 3 rows, filters/selects present |
| Export page CSV | PASS | Download captured: dmr-mrn-mapping.csv |
| Table columns | PASS | Headers: Legacy MRN, Supplier, Date, Lines, Qty, Bill amount, MRN match, System MRN, GRN |

## Stock Issues (MIS) - Functional Test (Live, 2026-12-27)
| Test | Result | Evidence |
|---|---|---|
| Open /stock-issues | PASS | H1 "Material Issues (MIS)", 6 rows, Issue Material/Previous/Next |
| Issue Material modal opens | PASS | Modal opened; fields/selects/date/qty present; Post Material Issue button |
| Post with insufficient stock | PASS (validation) | POST /api/stock-issues => 409 {"error":"Insufficient stock: available 0, requested 1"}; no server error |

## Supplier Invoices â€” Deep Live Lifecycle Suite (Live, 2026-12-27, deployed Vercel build observed)
Environment: Playwright headless Chromium desktop 1440x900 + mobile 390x844; live company admin account; synthetic records only; no payment performed. Created synthetic draft **SI-00022** / supplier bill `QA-LIVE-DRAFT-1798349009333` and submitted it; no existing/real customer records modified.

| Test | Result | Evidence |
|---|---|---|
| List, status counters, filters load | PASS | H1 "Supplier Invoices"; counters Total 9, Draft 4, Submitted 2, Approved 1, Paid 1; rows rendered; project filter options All projects / Main Project |
| Create modal fields incl classification & GST/terms | PASS | 13 labelled fields present: Supplier, Supplier Invoice Number, Remarks, Invoice Date, Payment Due Date, Linked GRN, Linked Purchase Order, GST Slab, Payment Terms, Project, Department, Work Location, Cost Centre; line item grid present; Invoice Attachment disabled until GRN linked (disabled=true) |
| GST preview calculation 2 Ã— â‚¹100 @18% | PASS | Preview: Subtotal â‚¹200, GST â‚¹36, Total â‚¹236 |
| Positive GST blocked when tax location unresolved (fail-closed) | PASS | POST /api/supplier-invoices => 400 `GST cannot be calculated: configure valid supplier and company GSTIN/state (place of supply), then create this invoice again. No invoice was saved.`; visible alert in active modal; modal stays open; no record created (search returned "No supplier invoices yet") |
| Positive GST persistence (CGST/SGST/IGST snapshots) | BLOCKED (prerequisite) | Live company row has company GSTIN/state null and test supplier state/GSTIN incomplete; API correctly rejects positive-GST new invoices. Legacy SI-00020 (created before fix) still has unresolved snapshot; Submit disabled with "Correct unresolved GST before submission" and match blocker GST_UNRESOLVED displayed. Requires company/supplier tax master data configured before positive test |
| Duplicate supplier bill number | PASS | Reusing QA-UAT-SI-20261226-RETEST-GST => 409 `Invoice number ... is already used by SI-00020`; error shown in modal |
| Due date before invoice date | PASS | Client validation blocked POST; visible alert "Due date cannot be before the invoice date." |
| Zero qty / negative rate | PASS | No POST; visible line errors "Quantity must be greater than 0." and "Rate is required." (note: line errors lacked role=alert; fixed in local source) |
| Cancel create modal | PASS | Modal closes, no record created |
| Stale modal state after Cancel/reopen | CONFIRMED BUG (live) | After Cancel from a failed due-date test, reopening New Invoice retained previous field values and the old due-date error alert; fixed locally in `openCreate` reset (pending deploy verify) |
| Create valid draft SI-00022 with classification/payment terms | PASS | POST 201 => docNo SI-00022, subtotal 150, tax 0, total 150, dueDate 2027-01-11; detail auto-opened |
| Persistence: classification, remarks, payment-term derived due date | PASS (API) | GET detail: projectId prj_â€¦2pj0nc, departmentId dep_â€¦tavvge, workLocationId wor_â€¦85hfjx, costCentreId cos_â€¦cgxkh6, paymentTermsId pay_â€¦4ja7xn, remarks saved, totalAmount 150, taxAmount 0, paymentTermSnapshot dueDate 2027-01-11 |
| Detail displays saved classification & remarks | FAIL (UI gap, live) | Detail modal text did not show Main Project, department civil, work location, cost centre, or invoice remarks; fixed locally by adding Classification & Remarks panel (pending deploy verify) |
| Draft detail controls: Submit | PASS | Submit button enabled (title "Submit invoice") since no unresolved GST; buttons visible: Submit, Upload File, Capture Photo |
| Draft edit / cancel / print / export | FAIL (missing features, live) | No Edit, Cancel Draft, Print, or Export controls/actions exist for draft invoices; matches prior UAT acceptance gap for edit/correct controls. Not implemented without approved feature scope; recorded as open acceptance gap |
| Detail warehouse field | FAIL (gap) | Invoice create/detail has Project/Department/Work Location/Cost Centre but no Warehouse selector/field; classification API persists only those four fields |
| 3-way matching panel (draft with no GRN/PO) | PASS | Detail shows "Normal approval is blocked" with blockers "No GRN is linked to this invoice." and "No purchase order is linked (directly or through the GRN)." |
| Attachment upload on DRAFT | PASS | POST /api/documents => 200 {ok:true,...}; Supporting Documents (1) card shows uploaded PNG |
| Attachment preview viewer | PASS | Viewer opened showing filename, "1 / 1", image rendered |
| Attachment download | PASS (content) / OBSERVATION | Download captured; file content 68 bytes matches uploaded 68-byte PNG. Suggested filename was prefixed with storage hash: `3f79f30e358dbd5c-qa-si-live-1798349009333.png` instead of original name; fixed locally via original fileName Content-Disposition (pending deploy verify) |
| Attachment delete with confirmation | PASS | Confirmation modal shown; DELETE /api/documents => 200; Supporting Documents (0); card removed |
| Camera capture intake | PASS (simulated) / PARTIAL | Input has `capture="environment"`; selecting synthetic image added "Captured photo preview (1)" with Confirm Upload/Discard; Discard cleared it. Real hardware camera capture unavailable in headless Chromium |
| Draft â†’ Submitted | PASS | POST detail action submit => 200 {"status":"SUBMITTED"}; header badge SUBMITTED |
| Maker-checker self-approval guard | PASS | Detail after submit shows "Awaiting another approver - self-approval is not allowed"; Approve/Reject buttons absent for creator |
| Attachment editing locked after submit | PASS | Upload File button absent after submission |
| Persistence after reload/search | PASS | Reload + search SI-00022 returned row: Main Project, 1 item, â‚¹150, SUBMITTED |
| Legacy approved invoice payment block | PASS | SI-00005 (APPROVED, matching failed): Mark paid disabled, Payment reference input disabled, alert "Payment blocked: PO/GRN/invoice matching or tax validation failed." |
| PO-GRN linkage and zero remaining billable | PASS | Selecting GRN-00017 auto-selected PO-00017 (RECEIVED) and showed "0 billable product(s) remaining." |
| Over-billing protection | PASS | Manual line qty 1 for product on fully invoiced GRN => 409 `Invoice qty 1 exceeds remaining billable qty 0 for product ...`; record not created |
| Project filter | PASS (within single project) / PARTIAL | Filtering Main Project shows SI-00022; only Main Project exists in test company, so exclusion against a second project and cross-company tenant test not executable live |
| Light/Dark theme toggle | PASS | Default dark (`html.dark` true); toggle switched to light and SI table rendered; toggled back |
| Mobile 390Ã—844 list + create modal | PASS | H1 Supplier Invoices; no page horizontal overflow (scrollWidth 390 = innerWidth 390); Create modal fits (x=15, width=360); Create Invoice visible |
| Mobile 390Ã—844 detail | PASS | SI-00022 detail opens and fits viewport (x=8, width=375, height=760) |
| Approve/reject â†’ payable creation â†’ synthetic payment tracking | BLOCKED (prerequisite/role) | Maker-checker forbids self-approval; no second approver credential available; no posted GRN with remaining billable quantity eligible for a matched positive invoice; positive GST also blocked by missing tax location. Not attempted to avoid unsafe/real payment |
| Console / runtime errors | PASS | Only expected browser console "Failed to load resource" for deliberate 400/409 validation probes; 0 page errors |

### Deployed verification (commit 8d03cc8, Vercel status success 2026-12-27T05:30:18Z, live Playwright retest PASS)
1. `app/supplier-invoices/page.tsx`: reset create-modal form, lines, attachment, GRN lines and validation errors each time New Invoice opens (fixes stale values/errors after Cancel/reopen); added `role="alert"` to line validation errors. VERIFIED LIVE: reopened modal after due-date validation error => supplier/invoiceNo/remarks/due/product all empty, 0 alerts, stale error absent.
2. `app/supplier-invoices/page.tsx`: detail now displays persisted Project, Department, Work Location, Cost Centre and Remarks. VERIFIED LIVE on new synthetic SI-00023: Project, Department (civil), Work Location, Cost Centre and remarks all rendered.
3. `app/api/files/[...path]/route.ts`: for transaction documents, download Content-Disposition uses saved original `fileName` instead of storage-key basename (keeps company-scoped ownership checks unchanged). VERIFIED LIVE: uploaded qa-retest-attach PNG on SI-00023, downloaded suggested filename equals original name and 68-byte content; delete cleanup PASS.
4. `app/warehouses/page.tsx` (already in merged origin main): Warehouse create plan-limit error VERIFIED LIVE after deployment: POST /api/warehouses => 409 "Plan limit reached", modal stayed open and displayed the error banner (no silent close).
4. `tests/unit/supplier-invoice-ui-regression.test.mjs`: 3 new regression tests; `tests/unit/live-qa-regressions.test.mjs`: loader resolves relative TS imports for `lib/supplierInvoiceMatch.ts`. Unit suite now 134/134 PASS; `npx tsc --noEmit` exit 0.


