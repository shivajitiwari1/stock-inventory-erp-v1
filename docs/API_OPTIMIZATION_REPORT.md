# API Optimization Report

Environment: local production build (next start) against the real Supabase project istsylxeyaslswkfbbwp (Frankfurt eu-central-1), measured 2026-12-21. All numbers below were actually measured; nothing is estimated unless explicitly labelled.

## Changes implemented

### 1. Parallel admission checks (`lib/costProtection.ts`)
`admitApiRequest` awaited the global, company, user and IP limiters one after another (4 round trips). Each limiter is a single atomic `INSERT ... ON CONFLICT DO UPDATE ... RETURNING`, so they are independent. They now run with `Promise.all` while preserving the same refusal priority (global -> company -> user -> ip) and the same 429 behaviour.

### 2. Tenant auth round trip removed (`lib/session.ts`)
The user lookup and the entitlement checks are independent once the tenant pool is resolved; they now run in parallel. Session validation, company status/epoch checks, module enforcement and immediate revocation semantics are unchanged.

### 3. Dashboard reads parallelized (`lib/dashboard.ts`, previous pass)
Six independent reads now run concurrently within the pool capacity.

## Preserved guarantees (not weakened)

- Session lookup still validates audience, expiry, 30-minute freshness and CSRF for writes.
- Company access still requires ACTIVE status, READY provisioning, active subscription, matching registry epoch.
- Module entitlements are still computed per request; nothing is cached across companies.
- Rate limits are still enforced atomically in shared storage; no limiter was removed, raised or bypassed.
- In-memory cost metrics remain local-only; no billing claim is made.

## Measured effect

| Endpoint | Before (warm) | After (warm) | Change |
|---|---|---|---|
| /api/warehouses | 2044-2093ms | **1508ms** | -~550ms |
| /api/inventory | 2023-2148ms | **1487ms** | -~600ms |
| /api/dashboard | 2249ms | **1643ms** | -~600ms |

(First request after start is slower: route compilation and cold pooler connects, measured at 5s for the first endpoint.)

## Remaining bottleneck

The ~1.5s floor is still round-trip bound. Further gains require consolidating session+company+marker into fewer statements or moving the database closer to the app. Not attempted in this pass.
