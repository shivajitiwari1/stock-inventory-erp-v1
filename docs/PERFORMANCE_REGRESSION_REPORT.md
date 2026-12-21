# Performance Regression Report

Environment: local production build (next start) against the real Supabase project istsylxeyaslswkfbbwp (Frankfurt eu-central-1), measured 2026-12-21. All numbers below were actually measured; nothing is estimated unless explicitly labelled.

## Functional and security regression after optimization

| Check | Result |
|---|---|
| TypeScript (`npx tsc --noEmit`) | PASS |
| Production build (`npm run build`) | PASS |
| API read audit (`node tests/web/api-read-audit.mjs`) | **116 passed, 0 failed** |
| Authenticated API calls after change | 200 for warehouses, inventory, dashboard |
| Tenant isolation | unchanged code paths; rate limit keys still per company/user/IP |
| Authorization | no check removed; refusal priority preserved |
| Stock integrity | no stock code touched in this pass |

## Behaviour preserved

- Rate-limit refusals still return 429 with the same scope priority.
- Session revocation, company suspension, epoch checks and module enforcement untouched.
- Cron configuration in `vercel.json` unchanged.

## Known risks

- Parallel limiter calls open up to 4 pooled connections briefly; the pool is bounded at 5, so this stays within capacity.
- No load test at scale was run; results are from single-request warm measurements.
