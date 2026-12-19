# BACKUP AND RECOVERY AUDIT (Phase 0/1)

**Date:** 2026-12-19  
**Project:** Medhavya Stock Inventory ERP SaaS  

## 1. Backup Scripts

- `db:migrate.mjs` — checksummed migration runner.
- `db:seed.mjs` — bootstrap company/roles/warehouse/Super Admin idempotent.
- `dmr:import.mjs` — DMR staging + register + reconciliation dry-run.
- `local-backup.mjs --label manual` — full backup (DB dump + private files + manifest SHA-256).
- `local-restore-check.mjs` — restore drill verifies counts/totals/DMR ledger balance into scratch DB.
- `erp-control.ps1 start/stop/status` — MariaDB lifecycle via phpMyAdmin.
- Dry-run purge available; six-month recoverable deletion.

## 2. Restore Drill

- Verified restore drill restores newest backup to scratch DB, matches counts (1889 DMR rows, 1 user), checks ledger balance.
- Encrypted backups packages; short-lived downloads audited.

## 3. Retention & Deletion

- Six-calendar-month recoverable deletion after explicit authorized request.
- No automatic deletion on expiry/suspension.
- Legal hold respected (`held=1`).
- Controlled purge worker exists but not executed here.

## 4. Known Issues

- Local export of cloud ERP data unavailable (master spec forbids cloud DB).

---

*All findings based on local code inspection and safe read-only queries.*
