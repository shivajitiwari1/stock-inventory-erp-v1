# Backup & Restore Test Report

## Full drill (PASS)
- Full dumps of the platform database and all 8 tenant databases, plus private storage and tenant credential files.
- SHA-256 checksums and a manifest were written.
- Every dump was restored into a separate scratch database and compared: platform restored 20 tables (5 companies, 2 principals at the time), tenants restored 78-82 tables each. Scratch databases were then dropped.

## Dedicated drill script
scripts/local-restore-check.mjs is written for the legacy single-database backup format: it expects db.sql, manifest.tableCount/rowCounts and platform-side dmr_import_rows/stock_ledger tables. In the multi-tenant architecture those live in tenant databases, so the script cannot validate this layout unmodified. The manual scratch restore above is the applicable evidence.

## Retention
No data was purged; the reset backups remain under backups/reset-2026-12-19T13-23-29-946Z.
