# Performance Before / After

Environment: local production build (next start) against the real Supabase project istsylxeyaslswkfbbwp (Frankfurt eu-central-1), measured 2026-12-21. All numbers below were actually measured; nothing is estimated unless explicitly labelled.

| Metric | Before | After | Notes |
|---|---|---|---|
| /api/warehouses (warm) | 2044-2093ms | 1508ms | -~550ms |
| /api/inventory (warm) | 2023-2148ms | 1487ms | -~600ms |
| /api/dashboard (warm) | 2249ms | 1643ms | -~600ms |
| Dashboard query fan-out | 6 sequential reads | parallel within pool | ~1.1s inferred saving at ~180ms/query |
| Tenant auth round trips | session, company, marker, user, entitlements (sequential) | user + entitlements parallel | -1 round trip (~0.2s) |
| Rate-limit round trips | 4 sequential | 4 parallel (same atomic upserts) | -~0.6s |
| Vercel function region | fra1 | fra1 | already aligned with Supabase eu-central-1 |
| Connection acquire | 1131ms cold | pool reused, 0ms warm | bounded pool preserved |
| Query round trip | 153-200ms | 153-200ms | network bound |

## Not measured / not claimed

- LCP/INP/CLS after the change in a warm browser run (the Playwright LCP measurement includes a cold server start; the earlier baseline was 6.4-6.7s).
- Bundle size before/after (no bundle change was made in this pass).
- Load testing at scale - no representative data volume exists in the QA tenants.
