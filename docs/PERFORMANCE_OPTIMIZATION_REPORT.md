# Performance Optimization Report

Date: 2026-12-21
Project: stock-inventory-erp-v1
Status: NOT MEASURED - no before/after claims

No LCP/INP/CLS, API latency or bundle measurements were taken. Existing code already uses pagination caps, pooled connections and bounded OCR processing. Recommended next steps: measure with Lighthouse and server timings, then optimize DMR reconciliation and list endpoints.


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
