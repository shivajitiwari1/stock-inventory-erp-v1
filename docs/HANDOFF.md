# Handoff: ERP testing and fixes, 2 January 2027

**Decision: CONDITIONALLY READY for client UAT.** Not production-ready: Super Admin, OCR, report totals and load were not tested (see Not tested).

## Live state

- Site: https://erp.ssgrouptech.com, deployed from branch `feature/erp-qa-20270102` with the Vercel CLI.
- **GitHub is behind production.** The logged-in GitHub account has no push rights to the repository. Until this branch is pushed and merged, any deployment from `main` removes these fixes.
- Rollback: `vercel rollback dpl_BKw8CiMebhiuP2kWvK1VKr1Nf8cG` returns to the version live before this work (`7e82349`).

## Fixed and checked live

| Priority | Defect | Fix |
|---|---|---|
| P0 | Next.js 16.2.6 was in range for published remote-code-execution and proxy-bypass advisories | Upgraded to 16.5.3; production advisories fell from 30 (2 critical) to 7 (0 critical) |
| P1 | Material Return never finished loading | Restored the disabled data load; added a unit test that catches the pattern |
| P1 | Users were sent to the login page when rate-limited, and in Safari when navigating quickly | Session check retries; only a real 401 signs out |
| P2 | `/upload-receipt` showed Access Denied | Redirects to GRN |
| P2 | PO, requisition, labour bill, return and reservation dialogs overflowed on phones | Responsive line cards |
| P3 | Sign-in and registration pages overflowed at 320px; about 170 controls had no accessible name | Fixed |

## Fixed and checked locally only

- Contractor billing is blocked when verified measurements exceed the work order quantity; measuring locks the work order.
- Reservations and transfers accept whole units only; reservation expiry keeps its time.
- GST uses the supplier's state when the supplier is inherited from a GRN or PO.
- Registration captures the first project; company admins manage projects within their plan limit.

## Open

| Priority | Item | Needs |
|---|---|---|
| P1 | A purchase return reduces stock but not the amount owed to the supplier | Owner decision on credit notes and GST reversal |
| P2 | Stock adjustments post immediately, with no second-person approval | Owner decision |
| P2 | Tenant `QA20261220` has 12 fewer foreign keys than the others. Migration `0072` restores them | Working `MIGRATION_DATABASE_URL`; the current password is rejected |
| P2 | Database TLS certificate is not verified in production | Set `SUPABASE_CA_CERT` in Vercel |
| P2 | 7 dependency advisories remain (`exceljs`, `mysql2`/`prisma` tooling) | No compatible fix published for `exceljs` |
| P3 | Lint reports about 310 existing problems | Separate clean-up |
| P3 | Unused schema `erp_tenant_ssbgroup_26d310dd` (939 products, no registry entry) | Owner confirmation before removal |

## Incident during testing

From 12:47 to 13:16 UTC some live requests failed with "read-only transaction". A test audit script set a session option through Supabase's shared transaction pooler (port 6543), and the option stayed on a pooled connection used by the site. Logs show about 60 failed requests: mostly notification polling from open browser tabs, plus 4 sign-in attempts. The option was cleared and all 12 connections checked. No data was changed.

**Never run `SET` through port 6543.** Use `BEGIN READ ONLY` or `SET LOCAL` inside a transaction.

## Not tested

- Super Admin after sign-in (needs the emailed code), company backup, export and retention
- OCR processing, attachments and file upload
- Report totals against transactions; exports and print layouts
- Notification emails, load testing, Core Web Vitals
- Creating transactions on the live site: workflows were run on an isolated local database

## Rerun

```
node tests/local-qa/local.mjs init     # first time only
node tests/local-qa/local.mjs serve
node tests/local-qa/<procurement|inventory|billing|transfers|reservations|controls|projects|authz|responsive|session|a11y>.mjs
node tests/local-qa/online.mjs company 0/2   # live, read-only; at most 2 shards at once
```
