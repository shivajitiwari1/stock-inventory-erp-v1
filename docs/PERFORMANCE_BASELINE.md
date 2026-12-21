# Performance Baseline

Environment: local production build (next start) against the real Supabase project istsylxeyaslswkfbbwp (Frankfurt eu-central-1), measured 2026-12-21. All numbers below were actually measured; nothing is estimated unless explicitly labelled.

## Infrastructure facts (verified)

| Item | Value |
|---|---|
| Vercel function region (project setting) | **fra1** (Frankfurt) |
| Supabase region | **eu-central-1** (Frankfurt) |
| Region alignment | Already aligned - no change required |
| Vercel crons | `/api/platform/cron/recovery` 02:00, `/api/ocr/process` 02:30 (preserved) |
| Pool configuration | `pg` pool, `DB_POOL_MAX` default 5, one pool per tenant schema, cached per process |

## Connection and query latency (pg against DATABASE_URL)

| Measurement | Value |
|---|---|
| First connection acquire (cold, pooler) | 1131ms |
| 5 parallel acquires (warm pool) | 972ms total |
| Single acquire after warm-up | 0ms (reused) |
| Single query round trip | 153-200ms |

## API latency before optimization (warm server)

| Endpoint | Before |
|---|---|
| /api/warehouses | 2044-2093ms |
| /api/products | 1994-2457ms |
| /api/notifications | 1954-2253ms |
| /api/inventory | 2023-2148ms |
| /api/quotations | 2207-2349ms |
| /api/approvals | 2201-2245ms |
| /api/stock-issues | 2038-2092ms |
| /api/dashboard | 2249ms warm (5.4-5.8s cold) |

## Browser baseline

| Metric | Value |
|---|---|
| /dashboard LCP (Playwright, local) | 6408ms |
| /inventory LCP (Playwright, local) | 6728ms |
| Responsive overflow 320-1440px | none |

## Diagnosis

The app's per-request floor (~2s) is round-trip bound, not CPU bound: every request performs multiple sequential queries (session, company, tenant marker, user, entitlements, rate limits) at ~150-200ms each. The dashboard additionally issued six sequential reads. The Vercel/Supabase regions are already aligned, so latency is dominated by query count, not location.
