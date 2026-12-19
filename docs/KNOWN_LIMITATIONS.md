# Known Limitations

Date: 17 December 2026

## Environment
- MariaDB **10.4.32** (XAMPP) is end-of-life. A migration plan to a maintained LTS on an isolated instance is documented but not executed. Do not upgrade in place.
- The original XAMPP data directory is corrupted (pre-existing) and is intentionally untouched; a separate clean instance (`C:\xampp\mysql\data-erp`) serves the ERP.
- The historical cloud database was never accessed; its business data is not available locally and no replica is claimed.

## Application
- Legacy tables now have `companyId` columns (migration 0005) but most legacy API queries are not yet company-scoped at row level; central RBAC and membership checks apply. Additional companies must not use unscoped data until this is complete.
- Row-level access (warehouse/branch/department/project) is modeled but only company-level isolation is enforced.
- Several ERP modules from the master spec are not implemented yet (PR, RFQ, quotations, gate entry, quality inspection, MIS, returns, consumption, transfers with in-transit, counts, adjustments, purchase returns, supplier invoices, reports/PDF/Excel exports, backup UI). Tracked in IMPLEMENTATION_PROGRESS.md.
- JWT sessions are revocable via `sessionVersion` but not opaque server-side sessions; the `user_sessions` table exists unused.
- Login throttling is in-memory (resets on restart).
- CSP header not yet configured.
- The DMR register is historical-only; 2,232 exceptions remain open pending business review (never auto-resolved).

## Data
- DMR workbook discrepancies (zero-bill definition, 14 duplicate candidates, 5 unresolved dates, bill-vs-line totals) are preserved and require human approval.
- Test fixtures are clearly labelled (`QA ...`) and cleaned up by each test script.
