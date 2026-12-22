# Approval Workflow Bug Fix Report

Date: 2026-12-22 · Environment: localhost:3000 (Supabase Postgres tenant schema) · No deployment performed

## 1. Root causes found

1. **Forced password change was unreachable for non-admin users.** `/change-password` is mapped to the `dashboard` page permission in `lib/routePermissions.ts`, so a user forced to change their password (HTTP 428) was redirected to `/change-password` and then denied with "Access denied" by `proxy.ts`.
2. **Supplier invoices were not part of the approval engine.** `submit` only flipped `status` to `SUBMITTED` without creating an `approval_requests` row, so My Approvals had nothing to decide and any approve path failed with "No pending approval found". Invoices submitted before this fix had no request at all.
3. **Supplier invoice approve/reject bypassed every check.** The endpoint changed the status directly: no PO-GRN matching gate, no maker-checker via the approval engine, no mandatory rejection reason, no rejection notification, no audit entry.
4. **My Approvals did not know supplier invoices.** `docType = 'SI'` was missing from the module map, the document target table and the `docNo` resolution in `app/api/approvals/*`.
5. **Rejection reason used `window.prompt`** (blockable, unstyled, no validation feedback) on the approvals page.
6. **Single-admin companies cannot approve their own documents** (self-approval is correctly blocked). With one admin this looks like "buttons not working"; it is a policy/role setup issue, not a bypass to remove.

## 2. Fixes implemented

- `proxy.ts`: `/change-password` is always reachable for an authenticated user.
- `app/api/supplier-invoices/[id]/route.ts`:
  - `submit` creates an approval request through `submitForApproval` (docType `SI`).
  - `approve` runs inside a transaction: invoice row locked, linked GRN row locked (`FOR UPDATE`) to serialize concurrent approvals, full 3-way match recomputed, approval blocked when the match fails.
  - `reject` requires a reason (>= 3 chars), records it in `approval_steps`, and creates a best-effort notification for the creator.
  - legacy `SUBMITTED` invoices without a request get one created on the first decision.
  - `approve-variance` action: requires `po.approve`, a reason (>= 5 chars), and blocks the invoice creator; records an `approval_requests` row (`SI_VARIANCE`, APPROVED) plus an `approval_steps` decision and an audit log entry.
  - `matchSummary` is stored on approval for audit.
- `app/api/approvals/[id]/route.ts`: `SI` added to module map and document targets; the same match gate and GRN lock run before deciding an `SI` approval.
- `app/api/approvals/route.ts`: `docNo` resolution for `SI` and `SI_VARIANCE`.
- `app/approvals/page.tsx`: approve/reject opens a labelled dialog; rejection reason mandatory; icon actions; loading state.
- `app/supplier-invoices/page.tsx`: Approve is disabled with an explanation when matching fails; reject confirmation dialog with mandatory reason; loading/disabled states; success/error message inside the modal.

## 3. Matching rules enforced server-side

- Invoice, GRN and PO must belong to the same company and supplier.
- GRN must be POSTED; PO must be APPROVED/ISSUED/PARTIAL_RECEIVED/RECEIVED for its rate to count.
- Remaining billable = GRN accepted − returns (grn_items.returnedQty) − quantities on other non-rejected invoices for the same GRN and product.
- Invoice quantity may not exceed remaining billable; invoice rate must equal the approved PO rate unless an audited variance approval exists.
- Duplicate supplier invoice numbers are blocked.
- Missing PO/GRN/PO rate, quantity overflow and unapproved rate differences all block normal approval. The UI never shows "3-Way Match Passed" when any of these fail.

## 4. Test results (real browser, Playwright + local dev server)

Test users: a maker (company admin) and a separate checker (created through `/api/users`, promoted to an approval-capable role for the test).

| Test | Result |
|---|---|
| Checker forced password change after first login | Page reachable after proxy fix; then login succeeds |
| SI-00003 detail with no PO linked | Shows "Purchase Order Not Linked", PO rate "Not available", badge "Purchase Order Missing" |
| Approve button for failed match | Disabled |
| Direct API approve of failed match | `409 {"error":"Cannot approve: No purchase order is linked..."}` |
| Submit creates approval request | Verified (`approval_requests` row for `SI`) |
| Price mismatch | Badge "Price Mismatch", approve blocked |
| Price variance approval (separate approver, reason) | `SI_VARIANCE` request APPROVED, reason stored, audit log written |
| Approve after variance | Invoice APPROVED, `matchSummary` stored |
| Reject with reason | Invoice REJECTED, reason stored in approval_steps, notification attempted |
| PO approval through My Approvals | APPROVED by checker |

## 5. Known limitations

- A company with a single admin cannot approve its own documents. Add a second approver or set an approval policy (maker-checker preserved by design).
- Creating an `ADMIN` user requires the company membership to be `isCompanyAdmin=1` and `role=ADMIN` in both `users` and `company_memberships`.
- Approval policies are empty in the demo data, so the default single ADMIN step applies.
- Other modules' approve/reject endpoints (MREQ, PR, RFQ, PO, counts) were reviewed and use the same engine, but only the supplier invoice and PO paths were exercised end-to-end in the browser.
