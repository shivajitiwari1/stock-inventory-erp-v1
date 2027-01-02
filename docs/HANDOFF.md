# Handoff: ERP testing and fixes, 2 January 2027

**Decision: CONDITIONALLY READY for client UAT.** See Open and Not tested for what stands between this and production.

## Live state

- Site: https://erp.ssgrouptech.com, deployed from `feature/erp-qa-20270102` (third pull request).
- Source: pull requests 7 and 8 are merged. The screen fixes below are on the branch only; until it is merged, a deployment from `main` removes them.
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
| P0 | The scheduled backup address accepted anyone who sent an `x-vercel-cron` header | Only `CRON_SECRET` is accepted; live returns 401 without it |
| P1 | Company backup, archive and restore never ran live | New worker in `lib/recovery.ts`; backup, hold, suspend, archive, restore and reactivate passed live on `QA20261220` |
| P1 | Gate passes carried "SSB Group" as letterhead for every company | Uses the signed-in company's name |
| P2 | Printouts: phone header over the document, pale text in dark mode, reports without a title | Print styles in `app/globals.css`; test `print.mjs` |
| P2 | Project Requests was outside the Super Admin layout | Shared `components/PlatformShell.tsx`; test `project-requests.mjs` |
| P2 | Dashboard out-of-stock and low-stock counted warehouse rows and ignored products never stocked | Counted per product; the four stock cards open the matching list |
| P2 | Dashboard requisition, DMR and recent-stock figures were misleading | Open requisitions only, waiting RFQs and DMR entries added, newest stock first |
| P3 | Company menu was not in working order | Ordered by workflow; current section stays open after refresh |
| P3 | Sign-in and registration pages overflowed at 320px; about 170 controls had no accessible name | Fixed |

## Installable app (PWA)

- Files: `app/manifest.ts`, `public/sw.js`, `public/offline.html`, `components/InstallApp.tsx`. The public files are listed in `publicPaths` in `proxy.ts`.
- The service worker stores only the offline page and one icon. Never cache pages or API replies: devices are shared. A unit test enforces this.
- There is no offline data entry and no push notification.
- Tests: `tests/local-qa/pwa.mjs` (set `PWA_URL` for a deployed site) and `pwa-apple.mjs`. Installing on a physical phone is NOT RUN.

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
| P1 | Restore cannot rebuild lost data. It proves the company still matches its encrypted archive and reopens it; loading a backup into an empty database has no tool yet | Decide whether to build it. Until then rely on Supabase's own database backups |
| P2 | Backups exclude attachments and can only be read with the current `SESSION_SECRET` | Keep a safe copy of that secret before changing it |
| P2 | The platform accepts at most 8 companies (`approval()` in `lib/platformWrite.ts`) | Owner decision before selling more |
| P2 | PDFs over 4 MB cannot be uploaded | Direct browser-to-storage upload, if needed |
| P3 | Lint reports about 310 existing problems | Separate clean-up |
| P3 | Unused schema `erp_tenant_ssbgroup_26d310dd` (939 products, no registry entry) | Owner decision. It may hold client data; do not touch without approval |

RFQ-00001 and RFQ-00002 in SSBGroup were cancelled in the database. Both were marked as synthetic test documents, so they were not resubmitted.

## Speed (live, 2 January 2027)

Median of three loads in desktop Chrome from the test computer. Largest paint 0.1 to 1.5 s on eight pages, layout shift at most 0.005, measured interactions at most 72 ms. API median about 365 ms with 1, 5 and 10 requests at once (142 requests in all); p95 475 ms at 5. At 10, the per-user rate limit refused 33 of 60 requests from the single test user. This does not show capacity for many users.

## Incident during testing

From 12:47 to 13:16 UTC some live requests failed with "read-only transaction". A test audit script set a session option through Supabase's shared transaction pooler (port 6543), and the option stayed on a pooled connection used by the site. Logs show about 60 failed requests: mostly notification polling from open browser tabs, plus 4 sign-in attempts. The option was cleared and all 12 connections checked. No data was changed.

**Never run `SET` through port 6543.** Use `BEGIN READ ONLY` or `SET LOCAL` inside a transaction.

## Recorded screen test (ACME, live)

Every module was added to, edited and deleted or cancelled through the real screens, with a second user approving. Earlier workflow tests called the API, so they missed faults in the forms themselves. Found and fixed:

- **New GRN could not be saved at all**: the form filled its lines under old field names, so the order link and quantities were lost.
- Supplier edits and transfer edits were refused (403); a transfer whose product was changed kept the old product.
- The first work location or cost centre could not be created (Parent was compulsory); tax rates needed an end date.
- A new payable bill was refused unless every optional amount was typed.
- Gate Entry hid its document upload behind an older copy of the same window, and its list columns were shifted.
- Completed transfers could be deleted. Only transfers that moved no stock can be; others are reversed.
- Suppliers and contractors named on documents could be deleted, orphaning them. Now refused (409).
- Wide windows slid under the menu; the Administrator role was offered for new users although the server refuses it.

**Test mistake.** The first live recording pressed a second Delete after its own and removed two ACME test suppliers ("QA Test Supplier 20261230", "QA-RESET-20261228-Supplier"). Both were restored with their original IDs, name, status and city or state. Any email, phone, address or GST number they held is lost. No other company was touched. The recorder now refuses changes to records it did not create.

ACME had no state on file, so no supplier invoice could be saved there; it is now set to Delhi. Check the state and GSTIN of every real company before use.

## Not tested

- Live: plan publishing (it would change the public price page), billing and company deletion (switched off in production). All three pass locally in `platform.mjs`
- Company export live (rate-limited during the check); passes locally
- GRN and gate entry attachments live (the test company has no such records); scanned PDFs, which the OCR engine does not support
- The DMR entry printout; the older MySQL scripts in `tests/integration`
- Notification emails; load from many users at once; speed on slow phones

## Rerun

```
node tests/local-qa/local.mjs init     # first time only
node tests/local-qa/local.mjs serve
node tests/local-qa/<procurement|inventory|billing|transfers|reservations|controls|reports|projects|authz|responsive|session|a11y|print|project-requests|platform>.mjs
node tests/local-qa/online.mjs company 0/2   # live, read-only; at most 2 shards at once
```
