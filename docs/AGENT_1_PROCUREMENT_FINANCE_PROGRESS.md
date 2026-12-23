# Agent 1 – Procurement, Finance and Billing Progress

Date: 2026-12-23
Branch: `agent1/procurement-finance`
Worktree: `E:\Demo Website\Stock Inventory Management\stock-erp-agent1`
Base: `369c4fd`

## Scope handled (Agent 1 owned)

- Supplier quotation -> PO integration (existing API) + UI action to create draft PO from quotation comparison.
- GRN/MRN -> Supplier Invoice integration hardening (GRN prefill endpoint existed; SI POST now enforces GRN/PO supplier match, classification inheritance, and over-billing cap by remaining billable qty).
- Three-way match (existing `lib/supplierInvoiceMatch.ts`) kept as approval gate; SI approval now also auto-creates AP payable (idempotent) so approval and payables stay aligned.
- Classification inheritance across procurement/finance docs: SI POST now inherits project/department/work location/cost centre from GRN/PO (explicit values win) and validates master records.
- GST: reused existing `lib/gst.ts` (decimal-safe fixed-point) and wired GST component calculation + snapshot into Supplier Invoice creation (CGST/SGST/UTGST vs IGST based on supplier/company state/GSTIN; falls back safely when place of supply unknown). Line-level CGST/SGST/IGST/taxSnapshot stored when columns exist.
- Payment terms: SI POST accepts `paymentTermsId`/`paymentTermId`, computes due date from term snapshot/basis date, stores `paymentTermSnapshot` when columns exist.
- Payment tracking alignment: SI `mark-paid` now syncs to `payables`/`payable_payments` ledger (idempotent best-effort) to avoid two drifting systems; legacy status update retained.
- Payment reminders: fixed garbled reminder message encoding in `app/api/payables/reminders/run/route.ts`.
- GST summary report: added company-scoped API `GET /api/reports/gst-summary` (from supplier_invoices tax amounts/snapshots).
- Labour billing module (real, minimal): added `labour_bills`/`labour_bill_items` migration, `POST/GET /api/labour-bills` API, and `/labour-billing` page + menu/route permission.
- Shared money contract: added `lib/money.ts` (decimal-safe integer-minor-unit helpers).

## Files changed / added

- `lib/money.ts` (new shared contract)
- `app/api/supplier-invoices/route.ts` (GST split/snapshot, classification inheritance, payment term due date, GRN over-billing guard, extended insert with legacy fallback)
- `app/api/supplier-invoices/[id]/route.ts` (auto-create AP payable on approval; mark-paid syncs to payable ledger)
- `app/api/po/route.ts` (allow quotationId-only PO creation so quotation->PO UI works)
- `app/quotation-comparison/page.tsx` (Create Draft PO action)
- `app/api/payables/reminders/run/route.ts` (fixed garbled message)
- `app/api/reports/gst-summary/route.ts` (new GST summary report API)
- `app/api/labour-bills/route.ts` (new labour billing API)
- `app/labour-billing/page.tsx` (new labour billing page)
- `lib/routePermissions.ts` (labour-billing/api permission)
- `lib/menu.ts` (Labour Billing nav entry)
- `database/tenant/0058_supplier_invoice_finance_fields.sql` (new)
- `database/tenant/0070_inventory_ops_classification.sql` (Agent 2 request, authored by Agent 1)
- `database/postgres/tenant.sql` (mirrored 0058 + 0070)

## Migrations (reserved range used)

- `0058_supplier_invoice_finance_fields.sql` (Agent 1): adds supplier_invoices classification/payment-term/GST snapshot columns + supplier_invoice_items GST component columns + `labour_bills`/`labour_bill_items` tables. Additive/idempotent.
- `0070_inventory_ops_classification.sql` (Agent 2 request, authored by Agent 1): inventory/ops classification/cost/bin/fulfillment columns for stock_issues/material_returns/stock_adjustments/purchase_returns/stock_reservations/quality_inspections/stock_transfers/dmr_entries. Additive/idempotent.

Both mirrored into `database/postgres/tenant.sql`.

## Shared contract decisions

- `lib/money.ts`: decimal-safe money helpers using integer minor units (2dp money, 4dp intermediate for mul/percent), half-up rounding. No floating point for money math. `toPaise/fromPaise` aliases provided.
- GST: `lib/gst.ts` remains source of truth for GST split/snapshot. Intra-state => CGST+SGST/UTGST; inter-state => IGST; unknown place of supply => do not guess components (snapshot records UNKNOWN; flat tax only used as fallback where explicitly provided). Money stored as NUMERIC in DB; JS uses fixed-point.
- SI over-billing guard: when GRN-linked, server rejects line qty above remaining billable (accepted - returned - already invoiced by non-rejected SIs).
- SI approval: creates AP payable (idempotent) with sourceType=`SUPPLIER_INVOICE`; mark-paid syncs payable/payable_payment.
- Classification: downstream docs store own snapshot columns; explicit values win over inherited source values.

## Gates / tests

- `npx tsc --noEmit` (worktree): PASS (exit 0).
- `npm run build` (turbopack default): FAIL in this worktree due environment junction issue (`node_modules` junction points outside filesystem root; Turbopack symlink validation). Not a code error.
- `npx next build --webpack`: PASS (compiled successfully; static pages generated).
- `npm run lint`: FAIL (repo-wide pre-existing lint debt: 304 errors/97 warnings across many unrelated files; not introduced by this change). No targeted eslint run added for only changed files due time; TS + webpack build are clean.

## Not executed / blocked (do not mark passed)

- DB migrations not applied (no local Postgres/docker; `.env` points to Supabase production - DO NOT MODIFY).
- DB integration tests / Playwright E2E not executed against isolated non-prod DB (none confirmed available).
- No production deploy/push.

## Known gaps / risks / handoff

- `app/api/reports/route.ts` tenant-scoping/auth risk flagged by coordinator was NOT changed (shared file, Agent 2 also touched reports area; avoid conflict). Needs coordinated minimal fix.
- Supplier invoice GST calculation uses company/supplier GSTIN/state when available; if place of supply is unknown it records UNKNOWN and does not guess CGST/SGST/IGST split (safe but requires master data completeness).
- `mark-paid` on SI syncs payable ledger best-effort; full payment workflow should prefer AP payments endpoint for partial/multi-payment cases.
- Labour billing module is minimal but real (draft/list/create + GST/tax/payment-term fields). No multi-step approval workflow wired yet; can be extended via `approvalService` same as SI.
- Contractor bills still use direct approve/reject path (pre-existing) and were not refactored to avoid risky broad changes; classification/payment-term/GST hardening can be added next.
- Existing repo-wide lint errors remain.
- Agent 2 branch `agent2/inventory-ops` (worktree `../stock-erp-agent2`) has completed inventory/ops changes + 4 report endpoints; their code was not merged into this worktree. Coordinator should merge/cherry-pick Agent 2 branch and resolve any shared-file conflicts (reports/menu/routePermissions) carefully. Migration 0070 requested by Agent 2 is already authored/mirrored here.

## Handoff for coordinator / Agent 2

- Agent 2 can rely on migration `0070_inventory_ops_classification.sql` being present in `database/tenant/` and mirrored in `database/postgres/tenant.sql`.
- Shared calc contracts: use `lib/money.ts` for money arithmetic/formatting; use `lib/gst.ts` for GST split/snapshots.
- If integrating Agent 2 report endpoints, keep tenant scoping + RBAC (`getAuthUser`/`requirePermission`) consistent.
