# Database Query Optimization

Environment: local production build (next start) against the real Supabase project istsylxeyaslswkfbbwp (Frankfurt eu-central-1), measured 2026-12-21. All numbers below were actually measured; nothing is estimated unless explicitly labelled.

## Measured database characteristics

- Query round trip: 153-200ms (direct pg connection to the Supabase pooler).
- Connection acquisition: 1131ms cold, 0ms when the pool is warm; 5 parallel acquires complete in ~972ms.
- Pools are bounded (`DB_POOL_MAX`, default 5) and cached per schema in `lib/controlDb.ts`; connections are reused across requests.

## What was optimized

- Reduced the number of sequential round trips per request (rate limits, auth lookups, dashboard reads) instead of micro-optimizing SQL text. With ~150-200ms per round trip this is the dominant cost.

## Index review

- The tenant template (`database/postgres/tenant.sql`) already indexes `companyId` on the major tenant tables and foreign-key/filter columns (`stock_issues`, `stock_ledger`, `purchase_order_items`, `dmr_import_rows`, `ocr_documents`, etc.).
- No index was added in this pass: with the current data volume (2 companies, a few rows per table) PostgreSQL correctly prefers sequential scans, so an EXPLAIN-based before/after would not be honest evidence. Adding speculative indexes without that evidence would risk write overhead for no proven gain.
- Recommended next step once representative volumes exist: capture `pg_stat_statements` and run EXPLAIN ANALYZE on DMR reconciliation, dashboard aggregates and list filters, then add only verified composite indexes (companyId + status/date).

## Supabase advisors

Not executed in this pass (requires the Supabase CLI/management advisor endpoint and a review cycle). Listed as an open item rather than claimed.

## Pool configuration

- `DB_POOL_MAX` (default 5) bounds connections per process; serverless instances are short-lived so total connections stay bounded by instances × 5.
- No unbounded pool was introduced and no credentials are logged.

## Supabase advisors (2026-12-21)

- Security: 83 lints, all `function_search_path_mutable`. Fixed the 6 `compat.*` helper functions with `ALTER FUNCTION ... SET search_path = pg_catalog, pg_temp` -> 77 remain (7 `platform`, 35 per tenant schema x 2). Those need a schema-aware search_path review before changing (they may rely on the tenant search_path), so they are documented, not blindly altered.
- Performance: INFO-level `unused_index` findings on platform tables (rate_limits.reset, events.companyId, messages.ticket, payments indexes). These are expected on a low-traffic QA database and were not dropped, since they serve production-scale queries.
