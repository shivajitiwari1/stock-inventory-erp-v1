# Supplier Invoice live UAT and focused regression — 26 December 2026 (IST)

Baseline reviewed: main `4ba52fcd7b446ba7319dc00c1301d84a5290150a`, Acme test company, live Vercel site /supplier-invoices. No real payment was made.

## Browser and data evidence
- PASS: list/status counters, invoice number search, status filter, invoice details, supplier-scoped PO/GRN selection, automatic GRN→PO linkage, already-billed receipt quantity remaining at zero.
- PASS: explicit due date earlier than invoice date rejected; Net 15 term derived 10 January 2027 from 26 December 2026; maker-checker protected own submitted invoice.
- FAIL: created QA-only draft SI-00020, bill QA-UAT-SI-20261226-RETEST-GST, qty 2 × rate ₹10, selected GST18. Preview ₹23.60; saved ₹20, tax zero. Existing SI-00019 exhibited the same issue. Supabase read-only check showed unresolved tax snapshot (unknown place of supply).
- FAIL: SI-00005 approved with matching failure and no payable; typing a reference enabled Mark paid. No payment was attempted. SI-00018 paid also had no linked payable. Source used a nonexistent payable status column and allowed missing payable.
- Source review: central final approval set invoice status without creating payable; detail approval had separate payable creation. Both must use the same finalizer rather than manufacture retroactive financial entries.
- UI observations: draft detail lacks edit/correct controls; project/classification and remarks are not clearly displayed in detail; browser date input uses browser locale while help describes DD/MM/YYYY. Existing draft/approved/paid records require finance reconciliation; no historical totals or statuses changed by this fix.

## Changes and verification before deployment
- Reject charged GST without resolved place of supply before insert; surface in the active dialog. Block submit/approval/payment for legacy unresolved taxable snapshots.
- Reject payment when matching fails, payable missing, unapproved, held, cancelled, invalid balance or no outstanding amount. Recheck under transaction locks and use actual payable columns.
- Unify detail and central final approval into a company-scoped transactional payable finalizer, with an existing-payable check.
- Six focused regression tests passed; strict typecheck of shared guards/match/finalizer passed; TS/TSX transpilation of changed routes and invoice page passed.
- No migrations, credential changes, historical financial updates or payment transactions performed.

## Pending / acceptance limits
Deployment status and live retest must be checked after this commit. Full browser + isolated database end-to-end approval creating a payable, actual test payment, attachment upload/download/delete/camera, rejected/multi-step approval, independent approver and cross-company/project negative tests, mobile/light theme and complete build/unit suite are not claimed PASS. Correct supplier and recipient tax master data before exercising the positive GST case. Existing QA draft remains for regression; do not pay. This is a focused UAT and safeguard patch, not a production financial sign-off.
