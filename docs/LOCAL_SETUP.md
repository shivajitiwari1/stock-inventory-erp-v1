# Local Setup

Everything runs on this machine only. No cloud services, no deploy.

## Prerequisites (already installed here)

- Node.js 24 · npm 11
- XAMPP (Apache for phpMyAdmin, MariaDB 10.4.32)

## Database

The ERP uses a dedicated MariaDB instance because the original XAMPP data directory is corrupted (see `CURRENT_SYSTEM_AUDIT.md`). Original data dir is untouched.

```powershell
# Start the ERP MariaDB instance (background)
& C:\xampp\mysql\bin\mysqld.exe --defaults-file=C:\xampp\mysql\my-erp.ini

# phpMyAdmin: http://localhost/phpmyadmin  (lists stock_inventory_erp)
```

Database accounts (all local-only, passwords stored in `.env`, never documented or printed):

| Account | Purpose | Privileges |
|---|---|---|
| `root@localhost` | Administration / phpMyAdmin | full (strong password) |
| `erp_app` | Application runtime | SELECT/INSERT/UPDATE/DELETE only |
| `erp_migrator` | Schema migrations (`npm run db:migrate`) | DDL on the ERP schema |
| `erp_backup` | Backups (mysqldump) | SELECT/LOCK TABLES/SHOW VIEW/EVENT/TRIGGER |

Apache (phpMyAdmin) and Next.js are bound to loopback only (`127.0.0.1`).

Configuration lives in `.env` (gitignored): `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `SESSION_SECRET`, `STORAGE_PATH`, `BACKUP_PATH`, `ADMIN_BOOTSTRAP_*`.

## First-time database setup

```powershell
npm run db:migrate   # applies database/migrations/*.sql with checksum history
npm run db:seed      # bootstrap company/roles/warehouse/Super Admin (idempotent)
```

## Run the app

```powershell
npm run dev          # development (http://localhost:3000)
npm run build        # production build
npm start            # production server (http://localhost:3000)
```

First login: `admin@localhost` with the password from `ADMIN_BOOTSTRAP_PASSWORD` in `.env` (never printed or committed). The app forces a password change on first sign-in.

## DMR historical import

```powershell
node scripts/dmr-import.mjs --dry-run    # validation/reconciliation summary
node scripts/dmr-import.mjs              # stage workbook (historical register only)
```

Workbook must be placed at `docs/private/DMR FROM 1st APRIL 2026.xlsx` (gitignored) or passed with `--file`.

## Backup / restore

```powershell
# Verified backup (DB dump + private files + manifest with SHA-256 checksums)
node scripts/local-backup.mjs --label manual

# Restore drill - restores the newest backup into a SCRATCH database and verifies
# table counts, row counts, DMR totals and ledger balance, then drops the scratch DB
node scripts/local-restore-check.mjs
```

Backups live in `backups/<timestamp>-<label>/` (gitignored, 10 kept by default, newest never deleted).

## Start / stop

```powershell
powershell -ExecutionPolicy Bypass -File scripts/erp-control.ps1 start   # MariaDB + Next.js
powershell -ExecutionPolicy Bypass -File scripts/erp-control.ps1 status
powershell -ExecutionPolicy Bypass -File scripts/erp-control.ps1 stop
```

The stack survives a Windows restart: after reboot run `start` - it needs no cloud connectivity.

## Troubleshooting

- `ECONNREFUSED 3306` - the ERP MariaDB instance is not running; start it with `my-erp.ini`.
- `Incorrect file format 'db'` - you started the ORIGINAL XAMPP instance; use `my-erp.ini` instead.
- `Refusing to connect to non-local database host` - `DB_HOST`/`DATABASE_URL` points somewhere remote; fix `.env` (cloud use is prohibited).
