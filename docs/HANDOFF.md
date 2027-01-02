# Handoff: ERP testing and fixes, 2 January 2027

**Decision: CONDITIONALLY READY for client UAT.** Not production-ready: load, page speed and destructive Super Admin actions were not tested (see Not tested).

## Live state

- Site: https://erp.ssgrouptech.com, deployed from branch `feature/erp-qa-20270102` with the Vercel CLI.
- Source: pull request 7, `feature/erp-qa-20270102` into `main`.
- Rollback: `vercel rollback dpl_BKw8CiMebhiuP2kWvK1VKr1Nf8cG` returns to the version live before this work (`7e82349`).

## Fixed and checked live

| Priority | Defect | Fix |
|---|---|---|
| P0 | Next.js 16.2.6 was in range for published remote-code-execution and proxy-bypass advisories | Upgraded to 16.5.3; production advisories fell from 30 (2 critical) to 7 (0 critical) |
| P1 | Material Return never finished loading | Restored the disabled data load; added a unit test that catches the pattern |
| P1 | Users were sent to the login page when rate-limited, and in Safari when navigating quickly | Session check retries; only a real 401 signs out |
| P2 | `/upload-receipt` showed Access Denied | Redirects to GRN |
| P2 | PO, requisition, labour bill, return and reservation dialogs overflowed on phones | Responsive line cards |
| P1 | OCR never worked in production: images timed out and PDFs returned 500 | The run-time files of both OCR libraries are now packaged; image and PDF read correctly live in about 3 seconds |
| P1 | Uploads over about 4.5 MB failed although the app promised 15 MB | Photos are reduced in the browser; other files over 4 MB get a clear message |
| P2 | `QA20261220` lacked 12 foreign keys | Migration `0072` applied to that tenant only; all registered tenants have 101 |
| P2 | DMR entry form was hard to use | Rebuilt: two rows per material, totals box, fixed footer |
| P1 | Super Admin could not disable any module that has menu pages ("Disable dependent modules first") | A module's own pages no longer count as dependents; switched DMR off and on for ACME |
| P1 | Supplier invoices and inspections could only be approved by an administrator | Both are now in Approval Configuration, with an `APPROVER` role |
| P2 | Dashboard out-of-stock and low-stock counted warehouse rows and ignored products never stocked | Counted per product; the four stock cards open the matching list |
| P2 | Dashboard requisition, DMR and recent-stock figures were misleading | Open requisitions only, waiting RFQs and DMR entries added, newest stock first |
| P3 | Company menu was not in working order | Ordered by workflow; current section stays open after refresh |
| P3 | Sign-in and registration pages overflowed at 320px; about 170 controls had no accessible name | Fixed |

## Approvers

Each active company has an `Approver` user who can approve but not raise or edit documents. All eight approval chains need that role; administrators can also approve, never their own documents. First sign-in: use Forgot password on the approver's address. Setup was tested end to end on ACME; on QA20261220 and SSBGroup only the records were created.

## Fixed and checked locally only

- **Supplier credit for returns.** Returned units first use up quantity not yet invoiced, then the newest approved invoice. The credit uses that invoice's rate and GST, lowers the payable and shows any refund due. Each credit is stored in `audit_logs` (`SUPPLIER_CREDIT`) because the runtime role cannot create tables. Code: `lib/supplierCredit.ts`.
- **Approval for stock adjustments and scrap.** Stock moves only when a second user approves. Code: `services/adjustmentService.ts`; approval chain `ADJ` in Approval Configuration.
- Report totals and Excel exports match the transactions (`reports.mjs`). Movement totals were always zero, and project cost counted unapproved purchase orders; both fixed.
- Contractor billing is blocked when verified measurements exceed the work order quantity; measuring locks the work order.
- Reservations and transfers accept whole units only; reservation expiry keeps its time.
- GST uses the supplier's state when the supplier is inherited from a GRN or PO.
- Registration captures the first project; company admins manage projects within their plan limit.

## Open

| Priority | Item | Needs |
|---|---|---|
| P2 | Database TLS certificate is not verified in production | Set `SUPABASE_CA_CERT` in Vercel |
| P2 | 7 dependency advisories remain (`exceljs`, `mysql2`/`prisma` tooling) | No compatible fix published for `exceljs` |
| P2 | Two SSBGroup RFQs were submitted before the approver existed, so they still need an administrator | Cancel and resubmit them |
| P2 | PDFs over 4 MB cannot be uploaded | Direct browser-to-storage upload, if needed |
| P3 | Lint reports about 310 existing problems | Separate clean-up |
| P3 | Unused schema `erp_tenant_ssbgroup_26d310dd` (939 products, no registry entry) | Owner decision. It may hold client data; do not touch without approval |

## Incident during testing

From 12:47 to 13:16 UTC some live requests failed with "read-only transaction". A test audit script set a session option through Supabase's shared transaction pooler (port 6543), and the option stayed on a pooled connection used by the site. Logs show about 60 failed requests: mostly notification polling from open browser tabs, plus 4 sign-in attempts. The option was cleared and all 12 connections checked. No data was changed.

**Never run `SET` through port 6543.** Use `BEGIN READ ONLY` or `SET LOCAL` inside a transaction.

## Not tested

- Super Admin suspend, archive, delete, restore, plan and billing changes; company backup, export and retention
- GRN and gate entry attachments live (the test company has no such records); scanned PDFs, which the OCR engine does not support
- Print layouts; the older MySQL scripts in `tests/integration`
- Notification emails, load testing, Core Web Vitals
- Creating transactions on the live site: workflows were run on an isolated local database

## Rerun

```
node tests/local-qa/local.mjs init     # first time only
node tests/local-qa/local.mjs serve
node tests/local-qa/<procurement|inventory|billing|transfers|reservations|controls|reports|projects|authz|responsive|session|a11y>.mjs
node tests/local-qa/online.mjs company 0/2   # live, read-only; at most 2 shards at once
```
