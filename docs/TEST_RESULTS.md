# Test Results

Last updated: 17 December 2026 - latest run after stock-transfers/supply-receipts engine conversion

| Suite | Command | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | PASS (exit 0) |
| Lint (new/touched files) | `npx eslint <paths>` | PASS (exit 0) - last run 17 Dec 2026 |
| Production build | `npm run build` | PASS - last run 17 Dec 2026 |
| API regression (16 read endpoints + product CRUD + negative cases) | session fixture script | 23/23 PASS - last run 17 Dec 2026 |
| Playwright E2E (login → forced change → dashboard) | `node tmp/e2e-change-password.mjs` | PASS - last run 17 Dec 2026 |
| Security: RBAC / isolation / revocation | `node tests/security/rbac-isolation.mjs` | **27/27 PASS** |
| Procurement flow (MREQ→PO→GRN over HTTP) | `node tests/integration/procurement-flow.mjs` | **24/24 PASS** |
| Approvals inbox flow | `node tests/integration/approvals-flow.mjs` | **7/7 PASS** |
| Document numbering admin | `node tests/integration/sequences-admin.mjs` | **9/9 PASS** |
| Master data (categories/UOM) | `node tests/integration/masters.mjs` | **11/11 PASS** |
| Notification worker | `node tests/integration/notification-worker.mjs` | **6/6 PASS** |
| Purchase Requisition flow | `node tests/integration/pr-flow.mjs` | **10/10 PASS** |
| Backup + restore drill | `node scripts/local-backup.mjs` + `node scripts/local-restore-check.mjs` | **10/10 PASS** |
| Concurrency/integrity (atomic posting, idempotency, sequences, approvals, host guard) | `npx ts-node --transpile-only --compiler-options {"module":"commonjs","moduleResolution":"node"} tests/concurrency/stock-concurrency.ts` | **15/15 PASS** |
| Playwright E2E (login → forced password change → dashboard) | `node tmp/e2e-change-password.mjs` | PASS |
| DMR import acceptance | `node scripts/dmr-import.mjs --dry-run` | matches spec counts (see DMR_WORKBOOK_AUDIT.md) |
| Backup/restore drill | mysqldump → scratch DB → count comparison | PASS (1889 rows, 1 user matched) |
| DB least privilege | `node scripts/db-security.mjs` | erp_app CREATE/ALTER/DROP/GRANT all denied; read allowed |

Environment: MariaDB 10.4.32 (XAMPP), runtime user `erp_app`, migration user `erp_migrator`, backup user `erp_backup`, root password protected. Loopback only.

Not yet present: Vitest unit suite, deadlock-race stress beyond the retry logic, Playwright suite for the new modules, cross-company tests for legacy tables (row-level scoping columns added in migration 0005 but queries not yet scoped).
