# Local Test Data Reset Report

## Verification
- DB_HOST confirmed local (127.0.0.1:3306) before any change.
- Platform principals found: usr_superadmin <shivajitiwari@gmail.com> and test_superadmin. Both preserved.
- Companies found: MEDHAVYA, OASIS, TEST004, TESTCO01, PROVTEST1. Three additional orphaned tenant stores had no company record.

## Backup
- Location: backups/reset-2026-12-19T13-23-29-946Z
- 9 database dumps (platform + 8 tenant databases), each checksummed and verified "-- Dump completed".
- Private tenant credential files and storage/tenants copied.
- MANIFEST.json and SHA256SUMS.txt written.
- Scratch restore check: all 9 dumps restored into temporary databases, verified (platform: 5 companies, 2 principals; tenants: 78-82 tables each), then the scratch databases were dropped.

## Deletion
- Companies removed: OASIS, PROVTEST1, TEST004, TESTCO01, MEDHAVYA.
- Tenant databases dropped: 8.
- Storage directories and credential files removed: 8.
- Platform rows removed with company FKs; registrations unlinked; sessions and recovery jobs removed.
- Deletion manifest: backups/reset-2026-12-19T13-23-29-946Z/DELETION_MANIFEST.json

## Preserved
- Platform Super Admin identity, password hash, MFA and recovery configuration (2 principals retained).
- Subscription plan versions (3), site plans (3), policies (4), website content (20), migration history.
- Audit events: 259 before and 259 after deletion.
- Original DMR source workbook (docs/private) and all application source.

## Verification after reset
- Companies remaining: 0 (before creating Oasis).
- No leftover company rows in any platform table.
