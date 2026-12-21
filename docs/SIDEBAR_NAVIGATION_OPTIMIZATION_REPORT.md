# Sidebar Navigation Optimization Report

Date: 2026-12-21
Status: **Implementation done for the identified code-level cause; before/after timing measurement not completed.**

## Root cause analysis

1. **Disabled route prefetching (primary, fixed).** Both sidebar link renderers (`components/Sidebar.tsx`, expanded menu and collapsed rail) passed `prefetch={false}` to `next/link`. Next.js therefore had to download each destination route's JavaScript chunk only after the click, which is the main cause of the multi-second tab switch. Removed in commit `d603925`.
2. **Per-request API floor (~1.5-2s).** Each destination page fetches data on mount and every tenant API call performs multiple sequential round trips (session, company, tenant marker, entitlements, rate limits) at ~150-200ms each. Round-trip reductions already implemented: parallel rate-limit checks, parallel auth lookups, parallel dashboard reads (commits `03affe0`, `1561984`).
3. **Instant visual feedback.** Added `app/loading.tsx` (route-level loader) and `components/GlobalLoadingBar.tsx` (tracks in-flight fetches) in commit `abd803c`, so a page is never blank while data loads.

## Slow routes identified

- All sidebar routes were equally affected by the chunk-download delay.
- Data-heavy routes (largest data time): `/dashboard` (~5.4s cold, ~2.2s warm before optimization), `/inventory`, `/quotations`, `/ocr`, `/dmr/mapping`.

## Before/after navigation timings

**Not measured.** The Playwright navigation-timing script could not run because the stored tenant session had expired (30-minute freshness window), and the measurement was not re-run in this pass. No timing numbers are claimed.

Existing measured evidence in this repo (not navigation-specific):

| Metric | Value |
|---|---|
| Warm API /api/warehouses | 2044-2093ms -> 1508ms after optimization |
| Warm API /api/dashboard | 2249ms -> 1643ms |
| Dashboard LCP (Playwright, local) | 6408ms (cold server, before round-trip fixes) |

## API calls before/after

Not measured per navigation. Each destination page issues its own company-scoped API calls on mount; no duplicate call was observed in code review, and independent calls are already issued with `Promise.all` on the pages reviewed (inventory, dashboard).

## Database queries before/after

- Round-trip-per-request reductions are documented in `docs/API_OPTIMIZATION_REPORT.md`.
- Per-navigation query counts were not instrumented.

## Code changes

| Commit | Change |
|---|---|
| `d603925` | Sidebar links use Next.js prefetching (removed `prefetch={false}`) |
| `abd803c` | `app/loading.tsx` route loader + global fetch progress bar |
| `03affe0` | Dashboard reads and tenant auth lookups parallelized |
| `1561984` | API admission checks (global/company/user/IP) run concurrently |

## Browser testing results

- Existing Playwright suite (desktop + Pixel 5) still passes for auth, module pages, UI toggles, MRN print, quotation GST, MREQ history, return qty, OCR UI and the procurement chain.
- The dedicated navigation-timing run for this report did not complete (expired seeded session); active-menu highlighting, rapid navigation and restricted-role navigation were not measured in this pass.

## Security regression results

- No authentication, RBAC, tenant isolation, session revocation or subscription code was changed for this optimization.
- `npx tsc --noEmit` and `npm run build` pass after the changes.

## Remaining bottlenecks

1. Auth/middleware round-trip floor (~1.5s per API request against the remote database).
2. Per-page data fetching after navigation; no tenant-aware client cache yet.
3. Navigation timing, request counts and rapid-navigation behaviour still need to be measured in a browser.
