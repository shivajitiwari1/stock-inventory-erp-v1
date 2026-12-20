# Performance Test Report

Date: 2026-12-20
Status: **NOT EXECUTED** - no performance measurements were taken in this pass, so no before/after claims are made.

## Why

The work in this pass focused on correctness fixes and functional regression tests (file API, DMR reconciliation, print/quotation display). No load generator, APM trace or production-safe profiling session was available in this environment.

## What is known from the code review

- Tenant list APIs use server-side pagination (`parsePagination`, page size capped at 100).
- Document downloads stream through the API or use 60-second signed URLs.
- DMR reconciliation executes aggregate subqueries per row group; on large imports these are the most likely slow queries.
- Platform/tenant pools are cached per process (`lib/controlDb.ts`).

## Recommended follow-up measurements

1. Record p50/p95 latency for dashboard, inventory, GRN, DMR reconciliation and file download endpoints on seeded data.
2. `EXPLAIN (ANALYZE, BUFFERS)` for DMR reconciliation and stock valuation queries; add indexes where sequential scans dominate.
3. Verify connection-pool sizing under concurrent tenant requests.
4. Check for duplicate client fetches in the UI (React effects) and add caching where safe.
5. Re-run after optimization and compare.

## Honest statement

No performance improvement is claimed. This report records the absence of measurement rather than inventing numbers.
