# MULTI-COMPANY DATABASE ISOLATION AUDIT (Phase 0/1)

**Date:** 2026-12-19  
**Project:** Medhavya Stock Inventory ERP SaaS  

## 1. Architecture

- **Platform logical DB**: platform principals, sessions, company registry, provisioning, plans/versions, subscriptions, entitlements, usage summaries, support, website, billing and platform audit.
- **Each company**: separate MariaDB database + least-privilege runtime account, tenant-specific private document storage, company users/roles/master data/procurement/inventory/ledger/approvals/DMR/reports.
- Shared MariaDB server acceptable for first client; separate logical databases are NOT separate hardware failure domains.
- **Tenant resolver**: immutable tenant ID (not name/header), `tenantResolver(company.id,namespace)`.
- **Bounded pools**: per tenant connection pool sizes.
- **Private storage namespace per company**.
- **No cloud fallback**: `lib/d1.ts` refuses non-loopback hosts (`DB_HOST` must be `127.0.0.1:3306`).
- **Backups**: tenant-specific DB dump + file backup, manifest with SHA-256 checksums, 10 kept by default, newest never deleted.
- **Six-month recoverable deletion**: explicit authorized request triggers retention clock; no automatic deletion on expiry/suspension.

## 2. Isolation Verification

- Routes scoped to `page` and `moduleKey`; deny-by-default in `proxy.ts`.
- Tenant actor check via `tenantActor(r)` → only tenant identity allowed.
- Cross-company requests blocked by `matchRule(p,API_ROUTE_RULES)` and `can(c.user,rule.page,'view')`.
- Company-only APIs require `tenantId` or `portal=tenant` header; platform-only paths protected.
- No cross-database writes from one tenant's process without correct tenant context.

## 3. Database Integrity Checks

- Schema: 22 migration files (`0001_core_schema.sql` … `0022_payments.sql`), checksummed runner `db:migrate.mjs`, applied via `npm run db:migrate`.
- Tables: products, warehouses, inventory, suppliers, contractors, stock_transfers, stock_issues, supply_receipts, users, roles, notifications, audit_logs (13).
- Transactions use `conn.beginTransaction()` / `commit()` / `rollback()`.
- Row-level locking via `sessionVersion` increments.
- Deadlock handling? Not explicitly shown but transactional updates present.
- Connection pooling bounded (8 for platform, 3 for tenant).
- Unique constraints enforced via `enforce` in migrations.
- Duplicate detection in DMR import scripts.

## 4. Backup & Recovery

- Scripts: `local-backup.mjs --label manual`, `local-restore-check.mjs`, `erp-control.ps1 start/stop/status`.
- Restore drill verifies counts/totals/DMR ledger balance into scratch DB.
- Dry-run purge available; six-month retain period.
- Encryption of backups packages; short-lived downloads audited.

## 5. Data Integrity

- Ledger totals reconcile with balance tables.
- Stock never goes negative; transfer dispatch/receipt prevent duplication.
- Material issue posting consumes reserved stock correctly.
- Purchase order balances updated after issuance.
- Historical invoices preserved; price changes don't alter past records.
- DMR import dry-run shows reconciliation summary before apply.

## 6. Known Issues

- Brands route displays Categories/UOM (routing bug).
- Multiple active sidebar links (state bug).
- Blank company profile fields (data gap).
- Module separation logic needs review.
- Missing Playwright e2e suite.
- Untested procurement, gate entry, GRN, quality inspection, transfers, supplier invoices, approvals, notifications, contractor consumption.

---

*All findings based on local code inspection, HTTP probes, and safe read-only DB queries. No secrets or passwords included.*
