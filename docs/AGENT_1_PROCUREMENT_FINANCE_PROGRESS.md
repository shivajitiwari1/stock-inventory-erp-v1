# Agent 1 - Procurement, Finance & Billing Progress

Subagent program: two agents, same tree. This file tracks **Agent 1** only
(quotations, supplier invoices / 3-way match, GST, payment terms, contractor and
labour billing, payable reports). Agent 2 notes live in
`docs/AGENT_2_INVENTORY_PROJECT_PROGRESS.md` / `docs/AGENT_2_HANDOFF.md`.

## Ownership

- Migrations: `database/tenant/0058_*.sql` .. `0062_*.sql` (max 5) - final set uses 0058-0061.
- Shared files owned by Agent 1: `database/postgres/tenant.sql`,
  `lib/sql/catalog.json`, `lib/menu.ts`, `lib/routePermissions.ts` and the
  progress / bug / dependency / security / browser-test / production-readiness docs.

## Final migration list (coordinator ruling: Agent 1 = 0058-0062)

| # | File | Purpose | Applied to Acme | Applied to QA |
|---|------|---------|-----------------|---------------|
| 0058 | `0058_quotation_finance.sql` | Supplier quotations: classification, GST slab + snapshot, payment terms + snapshot, GST components | YES | YES |
| 0059 | `0059_supplier_invoice_finance.sql` | Supplier invoices: classification, GST slab/snapshot, payment terms/snapshot, UTGST, payable link, line GST (absorbs the former `0058_supplier_invoice_finance_fields.sql`) | YES | YES |
| 0060 | `0060_contractor_bill_finance.sql` | Contractor bills: classification, tax/payment-term refs + snapshots, GST components, due date | YES | YES |
| 0061 | `0061_labour_bills.sql` | Single canonical `labour_bills` / `labour_bill_items` schema + workflow columns | YES | YES |
| 0062 | (unused) | - | - | - |

Both tenant schemas (`erp_tenant_acme_5ocv0_6c5bc454`,
`erp_tenant_qa20261220_11365466`) were migrated through the Supabase SQL API
(additive/idempotent), and `database/postgres/tenant.sql` mirrors 0058-0061.

### Labour schema reconciliation (X-1)

There were two incompatible `labour_bills` definitions: the branch definition
(`workOrderId`/`remarks`, items keyed by `labourBillId`) and a later one
(`billNo`, `supplyType`, `utgstAmount`, `totalAmount`, `payableId`, approval
columns). Final decision - **one schema, owned by `0061_labour_bills.sql`**:

- Base: the branch table that already exists in the tenant schemas (`labour_bills`
  with `workOrderId`, `remarks`; `labour_bill_items` keyed by `labourBillId`,
  with `workerName`, `workDescription`, `hsn`, `taxPercent`, GST amounts).
- Added by 0061: `billNo`, `supplyType`, `utgstAmount`, `totalAmount`,
  `payableId`, `approvedBy`, `approvedAt` (+ indexes).
- The API (`app/api/labour-bills`) uses `labourBillId` as the line FK and the
  workflow columns above. There is exactly one definition in the repository.

Agent 2's final range is 0063-0067. `0070_inventory_ops_classification.sql` is an
already-applied historical file outside the final ranges; it is superseded by
0063-0067 and is not renumbered because it has already run on both tenant
schemas (all statements are idempotent). Documented in `docs/AGENT_2_HANDOFF.md`.

## Module status

Status legend: DONE = implemented + runtime-tested, PARTIAL = implemented but
not runtime-tested, DEFERRED = not implemented.

| # | Module | Status | Evidence |
|---|--------|--------|----------|
| 1 | Supplier quotations + PO integration (classification, tax slab, payment terms) | DONE | Probe: quotation INTRA = CGST 18 + SGST 18, total 236, due date from terms; PO inherits project/department/tax/terms |
| 2 | GRN/MRN -> supplier invoice + 3-way matching | DONE | Match engine (`lib/supplierInvoiceMatch.ts`) + over-billing guard + approval gate; probe: 3-way match ok, approval creates payable |
| 3 | Classification inheritance (quotation, supplier invoice, contractor bill) | DONE | Quotation <- RFQ, supplier invoice <- GRN/PO, contractor bill <- Work Order (`lib/classification.ts`) |
| 4 | GST slab selection + snapshots (CGST/SGST/UTGST/IGST, never both) | DONE | `lib/gst.ts` through `lib/finance.ts`; probe INTRA/INTER; UTGST unit check |
| 5 | Payment terms / due date + payable tracking | DONE | Supplier invoice approval creates the AP entry and links `payableId`; AP payments mark the invoice PAID |
| 6 | Contractor bills classification; Labour billing | DONE | Contractor bill inherits WO; labour bill master + submit/approve/reject workflow + payable + UI |
| 7 | Reports: GST summary, labour cost, supplier/contractor payables | DONE | `/api/payables/reports?type=gst-summary|labour|outstanding` + `/api/reports/gst-summary`; payment-reports page tabs + Excel export |
| 8 | Shared docs | DONE | This file + IMPLEMENTATION_PROGRESS, BUG_FIX_REPORT, MODULE_DEPENDENCY_MATRIX, SECURITY_VERIFICATION_REPORT, BROWSER_TEST_REPORT, FINAL_PRODUCTION_READINESS_REPORT |

### Deferred / limitations (explicit)

- E-invoice / IRN generation and GSTR-1 filing export: **DEFERRED** (no e-invoice master or IRP credentials in the schema).
- TDS on contractor/labour bills: **DEFERRED** (no TDS section master).
- Multi-currency invoices: **DEFERRED** (single INR company currency).
- Browser (Playwright) E2E for the new screens: **NOT RUN** in this session - the runtime evidence is the API probe below. See `docs/BROWSER_TEST_REPORT.md`.
- UTGST for labour/supplier invoices is stored separately and only applies when the company is in a union territory; the Acme test company is in Maharashtra, so the UTGST path was verified by unit check, not by an API probe.

## Audit findings reconciliation

| ID | Verdict | Evidence |
|----|---------|----------|
| A1-1 `lib/money.ts` does not compile | FIXED | No bigint literals remain (`BigInt(...)` only); `npx tsc --noEmit` passes |
| A1-2 `roundMoney` rejects >2dp instead of rounding | FIXED | Half-up rounding implemented; verified `15.4995 -> 15.50`, `1.5*10.333 -> 15.50`, `1.005 -> 1.01`, `-15.4995 -> -15.50` |
| A1-3 most modules not implemented | FIXED | Modules 1,3,4,5,6,7 implemented; probe 12/12 |
| X-1 migration collision / two `labour_bills` schemas | FIXED | Unique 0058-0061; single labour schema in 0061; see reconciliation above |
| A1-4 UNKNOWN supply: header tax != component sum | FIXED | No component is guessed when place of supply is unknown: tax = 0 = CGST+SGST+UTGST+IGST, snapshot `taxStatus: UNRESOLVED`; probe verified 0/0/0 |
| A1-5 AP auto-create swallowed | FIXED | No try/catch around the payable insert; it runs in the approval transaction and a failure aborts the approval; probe verified payable + `payableId` |
| A1-6 labour billing UI thin | FIXED | Contractor/project/department/work-location/cost-centre/slab/terms dropdowns, search, pagination, INR formatting, dark classes, detail actions; no browser test claimed |
| A1-7 quotation-comparison header/body mismatch | NOT A DEFECT | Current file has 7 `<th>` and 7 `<td>` per row |
| A1-8 malformed reminder message | NOT A DEFECT | Current message: `` `₹${outstanding} outstanding on bill ... · due ${dueDate}.` `` with correct indentation |
| A1-9 BOM bytes | FIXED | BOM stripped from the touched files (menu, routePermissions, supplier-invoices, labour-bills, money, migration 0058) |
| HIGH-1 supplier `gstin/stateCode` columns | FIXED | Supplier query uses `gstNo`/`state`; no `stateCode`; probe supplier invoice POST = 201 |
| HIGH-2 labour INSERT column/value/param mismatch | FIXED | 30 columns, one literal `'DRAFT'`, 29 placeholders, 29 parameters (kept in sync, commented in code); probe labour bill POST = 201 |
| HIGH-3 swallowed payable | FIXED | Same as A1-5 |
| Suspected: AP double count | NOT A DEFECT | `outstandingOf` uses `netPayable` only; `billAmount` = taxable and `taxAmount` is stored separately; probe: payable net = invoice total |

Additional defect found and fixed during verification: `app/api/po/route.ts`
queried `quotation_items.companyId`, a column that does not exist, so creating a
PO from a quotation failed with 500. The query is now scoped through the
quotation id (the quotation itself is company-scoped).

## Test evidence (executed)

| Check | Command | Result |
|-------|---------|--------|
| TypeScript | `npx tsc --noEmit` | PASS (exit 0, no output) |
| ESLint (touched files) | `npx eslint app/api/quotations app/api/po/route.ts app/api/supplier-invoices app/api/contractor-bills app/api/labour-bills app/api/payables lib/finance.ts lib/money.ts lib/paymentReports.ts app/quotations/page.tsx app/supplier-invoices/page.tsx app/payment-reports/page.tsx app/labour-billing/page.tsx lib/menu.ts lib/routePermissions.ts` | PASS (no output) |
| Production build | `npx next build` | PASS |
| Runtime API probe | `node tmp/agent1-probe.mjs` against `next start` (isolated production build, 127.0.0.1:3101, Acme tenant, Supabase) | **12/12 PASS** - see below |
| UTGST unit check | `node --experimental-strip-types` on `lib/gst.ts` | PASS - UT: CGST 90 + UTGST 90 (SGST 0); INTRA: CGST 90 + SGST 90; INTER: IGST 180 only; UNKNOWN: all 0 |
| Browser / Playwright E2E | - | **NOT RUN** |

Runtime probe checks (all PASS):
1. Login as company admin.
2. Quotation: classification + 18% slab + payment terms (INTRA) - CGST 18 + SGST 18, total 236, due 2027-01-22.
3. Quotation submit + PO integration inherits classification/tax/terms.
4. Quotation: inter-state supplier yields IGST only (IGST 36, CGST 0, SGST 0).
5. Supplier invoice: GRN->invoice with GST snapshot, due date and 3-way match ok.
6. Supplier invoice: submit + approve creates the AP payable (no swallow).
7. Payments: AP payments settle the linked supplier invoice (invoice becomes PAID).
8. Labour bill: classification + GST split + terms, submit/approve, payable, payment.
9. Reports: GST summary from real documents (3 documents, CGST 18, SGST 18, IGST 0).
10. Reports: labour cost (net 226.00, paid 10.00).
11. Reports: supplier/contractor outstanding filter.
12. Excel export for the new GST summary works (xlsx 7024 bytes).

Probe test data was QA-prefixed and removed afterwards with `tmp/agent1-cleanup.mjs`
(SQL through the Supabase Management API). Temporary place-of-supply context on
the Acme company row was restored to its original NULL values.
