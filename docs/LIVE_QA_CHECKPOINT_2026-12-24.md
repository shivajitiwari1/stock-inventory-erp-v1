# Live QA checkpoint — 24 December 2026

## Scope
Source checkpoint: `7aae53d2a1d5c68a5a43fd4abe980108a6ebd8ef`.
Target: the existing Vercel test deployment. No production database migration or bulk deletion was made. Browser authentication and API credentials were kept private. Only the existing test company was used for writes.

## Live UI observations
- Company admin sign-in and dashboard: PASS.
- Page-level loader while switching from dashboard to quotation comparison: PASS.
- RFQ dropdown populated; RFQ-00001 showed 10 units, INR 7 unit rate, INR 70 pre-tax, INR 82.60 gross: PASS.
- PO list displayed real rows. Project and warehouse names absent; order and expected delivery date inputs lacked visible captions: defects.
- PO master dropdowns loaded project, department, location, cost centre, GST and payment terms.
- Manual DMR: created DMR-00129 in the test company, quantity 2 PCS, rate INR 7, INR 2.52 GST (INR 1.26 each CGST/SGST), total INR 16.52. Draft and submit verified. Audit history visible.
- DMR same maker approved their own record: FAIL (maker-checker). Record intentionally remains as test evidence; no GRN conversion/stock posting performed.
- Contractor bills UI displayed no bills while the authenticated GET endpoint returned 500: FAIL.

## Targeted code fixes
1. Enforce DMR maker-checker inside the locked transaction for both approve/reject; UI hides these actions for creator, last editor and submitter.
2. Contractor-bill SQL passes bare identifiers to compatibility layer, with company-scoped joins.
3. PO quotation lines scope through parent quotation and lock parent before calculating remaining quantities.
4. PO list includes project and warehouse names (company-scoped joins); date captions and larger popup.
5. Platform audit writer matches events reader and retains outcome.
6. Shared warehouse stock allocation SQL uses bare identifiers rather than double-quoted string tokens.

## Check results
- Six new targeted regression tests: PASS.
- TypeScript: PASS.
- Full existing + new MJS unit suite: 69/74 passed. Original checkpoint: 63/68 passed, same five failures (navigation/read-auth harness module resolver, DMR/upload-receipt loader assertions, GRN parallel query assertion).
- Supabase EXPLAIN-only query checks: contractor bills, PO list, quotation and platform event insert: PASS. No DML executed by those checks.
- Unauthenticated inventory and platform company APIs returned 401. Tenant account denied platform company API (401). These are narrow tests, not a penetration test.
- Existing test master data verified (projects, GST slabs, terms, cost centre and work location).
- Supabase advisors: 14 duplicate-index warnings and 87 mutable function search-path warnings. No SECURITY DEFINER function with mutable search_path found in the specifically checked platform/compat schemas. Broader function exposure/privileges need review.
- Production TLS CA configuration still requires verification; do not weaken TLS to work around it.

## Remaining
Separate checker approval, reject/re-submit, DMR-to-GRN, full procurement/invoice/payment/stock and contractor workflows, multi-company/project isolation, storage/OCR, Super Admin new session, and browser/performance/responsive acceptance. More project/classification enforcement across modules is required. Existing test failures must be addressed. No claim of production readiness. Preview deployment and retest must precede any promotion.

## Build gate update
- `npm run build`: PASS (production build finished, exit 0).
- Targeted ESLint: 3 existing errors in unchanged PO page code (hook setState-in-effect and two explicit-any accesses); no new lint errors found in the other touched files.
- Full suite remains red due to the five reproduced baseline failures. Do not merge or promote without preview runtime verification and the remaining acceptance checks.

## Round 2 — preview runtime and local test harness

Preview commit verified in Vercel deployment overview: `004d40412ae13af4e8370c783fc56e1deaec73a2`, status Ready, environment Preview. The public preview landing page opened inside the signed-in Vercel browser. A direct external API probe returned 401 Protected deployment, so no protection was bypassed; the company test account signed in securely in the browser.
- Preview dashboard: PASS.
- PO list: visible Project Name and Warehouse Name columns; PO-00001 displayed Pune Plant / Pune Central Warehouse; older PO-00006 displayed Not assigned. New form showed Order Date and Expected Delivery Date. Warehouse remained optional: mandatory project/warehouse validation and all downstream classification still outstanding.
- Contractor bills: authenticated browser navigation to the preview API returned JSON `[]` (previously HTTP 500 on production). Work Orders & Contractor Bills page rendered the empty list. Bill creation and payment have not been tested.
- DMR: created DMR-00130 in Main Project, Pune Central Warehouse against QA Verify Supplier with synthetic bill marker QA-DMR-CHECKER-20261224-R2; quantity 1, rate 7, GST 1.26, total 8.26, saved and submitted. Form showed "Awaiting another authorized approver (maker-checker)" and no Approve/Reject control for the current maker. This is UI-level verification; independent checker and direct forbidden-action API tests remain outstanding. No stock posting.
- No production deployment promoted or data deleted.

Local changes for second preview:
- Restore execution of navigation and read-auth performance suites after module/submodule import changes; real module registry used for read-auth test checks.
- Use page loader for the legacy standalone Upload Physical Receipt redirect, preserve redirect to GRN; DMR first-load guard remains active until settled.
- Run independent GRN count and list queries concurrently, keeping existing company filter and compatibility fallback.
- Type-safe PO sorting, zero-delay effect scheduling for immediate initial load and debounced searches. PO targeted ESLint errors fixed.
- `node --test tests/unit/*.mjs`: 97/97 PASS, including 23 individual checks formerly unable to execute.
- `npx tsc --noEmit`: PASS; targeted ESLint for GRN API, DMR page, legacy receipt route, and PO page: PASS.

Full module workflow, direct self-approval denial, separate checker, multi-tenant/project isolation, Super Admin, OCR, and payment/report/export tests remain pending. The preview uses the existing test datastore. Do not promote until verification is complete.

Additional gates: production Next.js build completed (202 static pages generated); SQL rewriter suite executed with its documented ts-node command, 19/19 PASS. Plain Node invocation of the TypeScript suite is unsupported due to extensionless imports; the documented command was successful.

## Round 3 — main branch and live Vercel acceptance

At owner's direction, fast-forwarded `main` from `7aae53d2` to `482749f37b1ebc576c3a1fed8174643edc426d54`. Vercel GitHub deployment status: success. The prior test branch remains as a rollback/reference checkpoint.
- 61 live checks: 60 matched expected HTTP responses; one probe used a non-existent hyphenated cost-centre endpoint. The actual UI endpoint `/api/masters/cost_centres` was subsequently tested and returned HTTP 200. All 52 tested company endpoints other than the probe typo reached expected responses; no HTTP 500 was observed.
- Authenticated company dashboard, database/storage health, procurement, PO, GRN, MRN, invoices, payables, work orders, contractor bills, stock, DMR, OCR lists, users, roles and other read routes were exercised with real existing data. Contractor bills no longer returns 500.
- Actual API security regression: anonymous access denied (401), tenant-to-platform access denied (401), spoofed identity header denied (403), invalid CSRF token denied (403). DMR-00130 maker's approve and reject were both rejected server-side with the explicit maker-checker reason (403), not merely hidden by the UI.
- Server-Timing median around 40 ms; max 424 ms in this run. End-to-end request median 3.4 s from the test environment; network/client timing is distinct from server processing. No browser load-time guarantee or load-test claim.
- Read-only classification and invoice audit reviewed ten documents: old unclassified PO/GRN/invoices, non-matching invoice fixtures and DMR records referencing a historical unassigned warehouse. These are data-quality or intentional negative-test findings, not every one a code defect.
- Via authorized company APIs, Main Warehouse assigned to the only active project (Main Project). Pune Central Warehouse correction was blocked by the existing stock/history guard (409); no forced reassignment. The specific unclassified submitted test PO-00006 (no GRNs or receipts) cancelled via normal workflow. No hard deletion or direct database rewrite. Approved/posted history and negative invoice fixtures retained.

## Round 4 — prevention of wrong transactional input

- PO create and submit require active project and warehouse; only matching or explicitly shared warehouse accepted; source RFQ project cannot be changed. UI requires and filters project/warehouse, auto-selects the sole active project, and clears dependent selections when project changes. Legacy issued/posted data not silently rewritten.
- GRN draft creation refuses unlinked/duplicate PO lines, mismatched product/project/warehouse; copies PO rate for linked line. Posting validates source PO status, line ownership, product, cumulative received quantity and PO rate before stock mutation.
- Supplier invoice creation blocks unrelated PO/GRN, supplier or project links. Matching gate blocks legacy mismatched PO–GRN links, missing supplier, and aggregated overbilling across repeated invoice product rows.
- Unit suite: 100/100 PASS. TypeScript and targeted lint PASS. Existing procurement fixture adapted for project/warehouse; the browser/DB integration suite itself was not executed by these local checks.
- Full multi-company browser E2E, independent approver workflow, OCR processing/upload and payment posting, all reports/exports, all legacy classifications, responsive design, and full security/performance acceptance remain pending. Runtime-check the second main deployment before declaring the new rules verified.

- Next.js full production build: PASS (202 generated static pages; exit 0).

## Round 4 — second main deployment runtime results

- Production code commit `3994c085ba4a2f58e78facc15fe340ab9c7499eb`: Vercel deployment success, production environment and main branch observed.
- 15/15 live targeted checks matched expected status. Missing warehouse and project: 400. Unassigned warehouse: 400. Correctly classified new test PO-00016: 201, Main Project / Main Warehouse, one line, verified persisted and submitted. Maker's self-approval: 403, resulting status stayed SUBMITTED.
- Duplicate GRN PO-line and unlinked GRN PO-line attempts: 400 before receipt creation. No extra stock posted by these negative tests.
- Independent maker/checker chain attempt: 6 checks, five successful prerequisite reads/login; temporary STAFF test user creation rejected with 409 Plan limit reached. No temporary user created; did not bypass subscription limits, change the plan, reset existing credentials, or approve own PO. End-to-end positive receipt, invoice approval and payment posting therefore still untested in this round.
- Legacy test data repairs confirmed: Main Warehouse assigned via API, PO-00006 cancelled via standard workflow. Historical Pune Central Warehouse ownership blocked by stock/ledger history, no changes. Existing rejected/mismatched invoice records remain as negative test cases, not falsely marked matched.
- No hard deletion, direct DB correction, real money transfer, or secret disclosure during these tests. Full browser/Super Admin positive acceptance, independent approval chain, and historical project migration remain open.
