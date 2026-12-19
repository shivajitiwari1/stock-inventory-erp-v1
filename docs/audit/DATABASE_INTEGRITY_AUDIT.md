# DATABASE INTEGRITY AUDIT (Phase 0/1)

**Date:** 2026-12-19  
**Project:** Medhavya Stock Inventory ERP SaaS  

## 1. Database Architecture

- **Platform logical DB**: platform principals, sessions, company registry, provisioning, plans/versions, subscriptions, entitlements, usage summaries, support, website, billing, platform audit.
- **Each company**: separate MariaDB database + private storage, least-privilege runtime account (`erp_app`), tenant-specific cache keys, background jobs scoped by tenant.
- **Shared server OK for first client**, but separate logical databases are NOT separate hardware failure domains.
- **Tenant resolver**: immutable tenant ID, not names/headers; `tenantResolver(company.id,namespace)`.
- **Bounded pools**: per tenant connection pool sizes.
- **No cloud fallback**: `lib/d1.ts` refuses non-loopback hosts (`DB_HOST` must be `127.0.0.1:3306`).
- **Backups**: tenant-specific dump + file backup, manifest with SHA-256 checksums, 10 kept default, newest never deleted.
- **Six-month recoverable deletion**: explicit authorized request triggers retention clock; no automatic deletion on expiry/suspension.

## 2. Tables & Schema

13 core tables:
- `products`, `warehouses`, `inventory`, `suppliers`, `contractors`, `stock_transfers`, `stock_issues`, `supply_receipts`, `users`, `roles`, `notifications`, `audit_logs`.

Migrations: 22 files (`0001_core_schema.sql` … `0022_payments.sql`) with checksummed runner `db:migrate.mjs`, applied via `npm run db:migrate`.

## 3. Data Types & Integrity

- Primary keys, foreign keys, unique constraints enforced in migrations.
- Decimal-safe arithmetic; no floating-point financial calcs.
- Row-level locking via `sessionVersion` increments.
- Deadlock handling? Transactional updates present; rollback on error.
- Connection pooling bounded (8 platform, 3 tenant).
- Duplicate detection in DMR import scripts.

## 4. Transactions & Rollbacks

- All writes wrapped in `conn.beginTransaction()` / `commit()` / `rollback()`.
- Example: `reset(c)` transaction updates password hash, inserts reset row, revokes sessions, commits or rolls back.
- `query(...for update)` used for single-row updates.
- `transaction(fn)` helper for multi-step.

## 5. Backup/Restore Drill

- Scripts: `local-backup.mjs --label manual`, `local-restore-check.mjs`, `erp-control.ps1 start/stop/status`.
- Restore drill verifies counts/totals/DMR ledger balance into scratch DB.
- Dry-run purge available; six-month retain period.
- Encryption of backups packages; short-lived downloads audited.

## 6. Known Issues

- Brands route shows Categories/UOM (routing bug).
- Multiple active sidebar links (state bug).
- Blank company profile fields (data gap).
- Module separation logic needs review.
- Missing Playwright e2e suite.
- Untested procurement, gate entry, GRN, quality inspection, transfers, supplier invoices, approvals, notifications, contractor consumption.

---

*All findings based on local code inspection, HTTP probes, and safe read-only DB queries. No secrets or passwords included.*
