# DMR Implementation Report

## Audited baseline
Existing DMR tables, import script (scripts/dmr-import.mjs), register (/dmr), exception queue (/dmr/reconciliation) and six API routes were inspected before changes. Historical workbook facts (1,889 lines, 988 distinct MRNs, 2,232 exceptions) come from docs/DMR_WORKBOOK_AUDIT.md and were not re-imported in this pass.

## Implemented in this pass
- Navigation: eight DMR Register entries in lib/menu.ts (DMR Dashboard, Daily Material Register, Import DMR, Import History, Reconciliation, Exceptions, MRN / GRN Mapping, DMR Reports), all gated by the dmr module and dmr page permission. No DMR entries exist in the Platform Super Admin menu.
- app/dmr/dashboard - company-scoped KPI cards, status cards, financial totals and Recharts trend/supplier/material charts fed by /api/dmr and /api/dmr/reports, with date, batch, supplier and material filters.
- app/dmr/import-history - batch provenance and validation counts from /api/dmr/batches.
- app/dmr/import - drag-and-drop Excel preview (extension/size/magic validation, worksheet list, header mapping report, first rows). No server commit from the browser.
- app/dmr/mapping - legacy MRN versus live MRN comparison with status pills, pagination, supplier filter and CSV export.
- app/dmr/reports - report type switcher (Summary, Supplier, Material, MRN, Exceptions, Batch), filters, generic table rendering, CSV export and print/PDF.
- app/dmr/exceptions - shares the verified exception-resolution UI.
- Fixed /api/dmr/reconciliation?type=mrn, which referenced a non-existent grn_receipts table; GRN status is now reported honestly as NOT LINKED.
- Fixed type errors that blocked the production build in DMR, MRN and stock-issue routes.

## Verified
- Production build passes (Next.js 16.2.6, Turbopack).
- All eight DMR screens return HTTP 200 for an active company; no console errors after the dashboard key fix.

## Remaining limitations
- Server-side upload/commit API for browser imports is not implemented; staging uses the operator script.
- MRN/GRN mapping is read-only (no manual match write API); GRN linkage awaits a GRN document table.
- Exception reopen and correction history are not implemented.
- PDF export is print-based; no queue for large reports.
