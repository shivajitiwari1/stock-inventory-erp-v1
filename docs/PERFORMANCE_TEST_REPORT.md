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


---

## Update 2026-12-21 - performance pass (measured)

### Measurements (local production build, warm server, real Supabase)
- Per-query latency to Supabase: 158-200ms (measured directly with pg: select 1 = 200ms; each tenant query 158-200ms).
- Every tenant API request pays ~2.0s of auth/middleware round-trips (/api/warehouses 2044ms, /api/notifications 1954-2253ms).
- /api/dashboard: 5.4-5.8s cold, **2249ms warm after the fix** (cold route + pool startup dominates the first call).

### Changes
1. `lib/dashboard.ts`: the six independent dashboard reads (products, inventory, movements, warehouses, ERP aggregate, DMR aggregate) now run with `Promise.all` instead of sequentially. With ~180ms per query the old code paid ~1.1s extra per dashboard load; the warm dashboard now costs about the same as a single-query endpoint.
2. `lib/session.ts`: tenant user lookup and entitlement checks run in parallel (one round trip less on every API request, ~0.2s).

### Remaining bottleneck (honest)
The ~2s per-request floor comes from the number of sequential round trips in authentication/middleware against a remote database (session, company, tenant marker, entitlements, rate limiting) at ~180ms each. Reducing it further needs an auth/rate-limit query consolidation or a DB closer to the app region - not attempted here.
