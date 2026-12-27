# Final UAT Readiness Report — independent release verification

Date: 26 December 2026 (IST)
Project: Stock Inventory ERP v1
Baseline commit: 56820a831d2c180703a9538750abf338eb2af1ba
Baseline Vercel deployment: HQdpvW1884V3wGRj7oqTwKBvXhiC (Production, Ready; GitHub Vercel status success).
Live site: https://stock-inventory-erp-v1.vercel.app

## Status: UAT in progress, NOT production-certified

### Observed online baseline checks
- PASS: authenticated Company Administrator workspace and Supplier Invoices list loaded (7 records).
- PASS: DMR list opened, reloaded, and DMR-00130 details opened without an observed automatic print popup; no print iframe before deliberate actions.
- PASS: /dmr/import returned layout-based Access Denied with sidebar, company identity, company-specific message and separated navigation buttons. Back to DMR Register worked.
- FAIL: Import Excel button still visible when the exact import submodule is disabled.
- FAIL: DMR Print action did not create a print frame or open another tab. Source confirms the handler only assigned state after the previous wrapper was removed. Native OS print dialog is not visible to the cloud automation, so no visual native print verification is claimed.
- Source finding: import POST only checked parent module and view/edit; exact import submodule and import-action permission now checked before file processing.
- Baseline production deployment appears already successful from Vercel and GitHub; no manual CLI redeploy required.

### DMR-PRINT-001 and DMR-IMPORT-001 patch
- Explicit click creates a same-tab print iframe with escaped document HTML; no auto-print effects. After-print cleanup and fallback; repeat print uses fresh content.
- Exact `dmr:/dmr/import` entitlement, parent module, and RBAC required for UI/API import.
- Manual DMR and export unchanged; no migrations or production record changes.

### Local validation evidence (this patch only)
- `node --test tests/unit/dmr-print-entitlement.test.mjs`: 3/3 passed (exit 0).
- `tsc --noEmit --strict --skipLibCheck --target ES2022 --module ESNext --lib DOM,ES2022 lib/printDocument.ts lib/dmrImportAccess.ts`: exit 0.
- TypeScript transpilation of modified DMR page and import route: zero syntax diagnostics.
- Full current checkout, all 122 existing tests, complete typecheck/build and cross-browser native print tests: NOT RUN locally; the available local dependency tree is an older snapshot.
- New production deployment and targeted live smoke checks are recorded below.

### Remaining acceptance blockers
- Supplier Invoices: GST submitted/stored mismatch on SI-00019; approved/paid invoices with missing payables; attachment counts mismatch; unsafe mark-paid eligibility; draft correction, classification and contractor/labour GUI gaps. These were observed in prior UAT and have not been fixed by this DMR patch.
- Full approval/payment E2E, two-company/project isolation, storage/library downloads, security and performance acceptance: pending.
- Dependency audit: reported numbers conflict (2 critical + 30 high + 6 moderate = 38, not 32); independently audit and resolve/review actual exploitable findings.
- Schema drift/nullability remains a residual risk requiring verification; no schema changes made.

No credentials stored in this report. No production data deletion, credential rotation, manual deployment command or migration performed. No independent subagent review; checks performed sequentially.

### Live verification of the new release
- Verified code commit: 44e10d49536b61280e8012b9534717047d6709c2 (main).
- Vercel deployment: HBrFenoMdaK2KmLNCNDwtgtkAPtc. GitHub Vercel combined status: success. Automatic deployment followed the main branch push, without CLI authentication.
- PASS: online DMR register reload, two existing entries visible, no print frame on initial load/reload.
- PASS: disabled Import Excel button absent from the register; Import DMR sidebar item absent. New DMR Entry, Export Excel, Export PDF remain visible. No manual record created in this check.
- PASS: DMR-00130 details displayed correct visible quantity 1, rate 7.00, tax 1.26, total 8.26; no print frame before click.
- PASS (browser DOM): deliberate detail Print click creates one same-page print iframe; URL remains /dmr, no visible print error. Reload removes the frame. Native print dialog appearance, correct print preview content and physical output remain unverified; mock regression verifies content and repeat print cleanup.
- PASS: direct /dmr/import remains denied with correct ERP layout and company-specific message. Back to DMR Register navigates toward the permitted register.
- Backend denied import POST and both enabled/disabled import scenarios are covered by targeted entitlement/source tests; no live upload/import was attempted. Full runtime security/role matrix is still pending.
- This evidence update is documentation-only; no changes to deployed application source.
