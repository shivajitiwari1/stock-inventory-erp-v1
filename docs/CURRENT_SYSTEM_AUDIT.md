# Current System Audit (Phase 0/1)

Date: 17 December 2026 · Project root: `E:\Demo Website\Stock Inventory Management\stock-inventory-erp`

## Verified baseline (evidence-based)

| Area | Finding | Classification |
|---|---|---|
| Framework | Next.js 16.2.6 (App Router, Turbopack), React 19.2.4, TypeScript 5, Tailwind v4 | verified |
| Auth | JWT session cookie (`jose`, HS256, 7-day), bcryptjs hashes, `proxy.ts` middleware (Next 16 renamed middleware → proxy) | verified |
| Data layer | `lib/d1.ts` raw SQL adapter against **Neon PostgreSQL** (cloud); `lib/db.ts` legacy JSON file fallback; Prisma schema is reference-only (provider `sqlite`, unused at runtime) | verified |
| Tables | 13: products, warehouses, inventory, suppliers, contractors, stock_transfers, stock_issues, stock_movements, supply_receipts, users, roles, notifications, audit_logs | verified |
| Pages | 17 feature pages (dashboard, products, inventory, stock-management, stock-transfers, alerts, reports, suppliers, supply-receipts, stock-issues, contractors, warehouses, users, notifications, audit-logs, login + dmr new) | verified |
| APIs | 47 route files under `app/api` (CRUD per resource + dashboard/reports/migrate) | verified |
| File uploads | `@vercel/blob` cloud storage (supply-receipt PDF/images) | verified |
| Tests | No automated test suite existed; `tsc`, `eslint`, `next build` were the only gates | verified |
| Cloud dependencies | Neon DB URL, Cloudflare D1 API token, Vercel Blob token, `NODE_TLS_REJECT_UNAUTHORIZED=0` in `.env` | verified |

## Critical findings

1. **Local XAMPP MariaDB datadir is corrupted** (pre-existing, unrelated to this project):
   - Privilege tables: `Fatal error: Can't open and lock privilege tables: Incorrect file format 'db'`.
   - An InnoDB page is corrupt (`space=114`), which crashed `mysqld` during a best-effort dump of the user's older databases.
   - The original data directory (`C:\xampp\mysql\data`, ~124 MB) was **not modified**: it was copied to a private backup first, and the broken system tables were restored in place after the failed repair attempt.
2. **No local export of the cloud ERP data exists.** The master spec forbids connecting to the cloud database, so historical cloud records are unavailable locally. The local database was initialised fresh (bootstrap admin/company/warehouse only) - no business data was invented.

## Environment decisions

- The ERP runs on a **separate, clean MariaDB instance** (`datadir=C:\xampp\mysql\data-erp`, config `C:\xampp\mysql\my-erp.ini`, port 3306, InnoDB, utf8mb4) because the original datadir cannot start without crashing. phpMyAdmin on `http://localhost/phpmyadmin` lists this instance.
- Original XAMPP datadir remains on disk untouched for later recovery.
- Local-only guard in `lib/d1.ts` refuses any non-loopback DB host. No cloud fallback.

## Safeguards created

- Git checkpoint ref: `refs/checkpoints/phase-a-20261217-150408` (worktree snapshot, nothing pushed).
- Private project zip backup: `C:\Users\omtiw\AppData\Local\Temp\opencode\erp-backups\phase-a-20261217-150519.zip` (16.4 MB, includes original `.env` copies).
- MySQL datadir backup: `...\erp-backups\mysql-datadir-20261217-150721`.
- Database dump + verified restore drill: `backups/db-*.sql` restored to a scratch DB with matching counts (1889 DMR rows, 1 user) - see IMPLEMENTATION_PROGRESS.

## Gap summary (vs master specification)

Implemented this phase: local MySQL stack, adapter with pooling/transactions/retry, checksummed migration runner, bootstrap seed with forced password change, server-side RBAC helper, DMR staging + register + reconciliation, private local file storage, rate limiting, origin validation, header spoofing protection.

Not yet implemented: procurement (PR/RFQ/PO), gate entry, GRN, quality inspection, material requisition/issue/return/consumption, transfer upgrade with in-transit, purchase returns, counts/adjustments, supplier invoices, approval engine, document sequences, multi-company UI/tenant scoping of all legacy tables, PDF/Excel exports, notification worker, backup UI, full test pyramids (unit/integration/concurrency/Playwright), full server-side RBAC on all legacy APIs.
