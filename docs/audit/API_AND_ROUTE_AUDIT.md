# API AND ROUTE AUDIT (Phase 0/1)

**Date:** 2026-12-19  
**Project:** Medhavya Stock Inventory ERP SaaS  

## 1. Route Inventory

- **Public**: `/`, `/features`, `/industries`, `/pricing`, `/demo`, `/register`, `/contact`, `/support`, `/faq`, `/privacy-policy`, `/terms`, `/refund-policy`.
- **Company login**: `/login` and company-specific.
- **Super Admin**: `/super-admin/login`, MFA flow, dashboard, companies, modules, plans, billing, support, website, audit, settings, health.
- **API**: 47 route files under `app/api`. Public paths protected; write forms require session.
- **Route rules**: deny-by-default in `proxy.ts`; explicit allowlist per method/business action (`routePermissions`).
- **MatchRule**: longest specific match, distinct rule IDs.
- **Action mapping**: GET/HEAD → view; POST/PUT/PATCH → add/edit; DELETE → delete; etc.

## 2. Authentication & Authorization

- `POST /api/auth/login` — email/password or company code/slug + enrollment.
- `POST /api/auth/forgot-password` — sends verification code to email.
- `POST /api/auth/reset-password` — token from reset link, password, companyCode.
- `GET /api/platform/login` — platform actor lookup.
- `GET /api/users/{id}` — user details, role, status, permissions, companyId.
- `GET /api/roles` — roles list.
- Rate limit: `rateLimit('actions:<actor>',50,60000)`, `rateLimit('api',900,60000)`.
- CSRF headers on all POSTs.
- Origin/host validation (`localhost` only).

## 3. Pagination & Filtering

- URL params: `page`, `pageSize`, `offset` via `parsePagination()`.
- Filters by date/status/plan/company/subscription.
- Pagination shows Previous/Next for >20 rows.

## 4. Error Handling

- Custom `HttpError` with `{status, message}`.
- Generic response: `{error: 'Internal server error'}` 500.
- Status codes: 401 unauthorized, 403 forbidden, 404 not found, 429 too many requests, 400 bad request.
- Audit logs inserted on success/failure.

## 5. Ownership Checks

- `can(user,page,action)` ensures tenant-only access.
- `matchRule(p,routes)` restricts pages.
- Platform-only paths restricted to platform audience.
- Company APIs require tenant context and action checks.

## 6. Missing Items

- No Playwright e2e tests.
- Notion of missing index columns (e.g., `stock_transfers` uses `r.namespace,r.epoch`).
- Some query parameters like `coalesce(sum(...),0)`.

---

*All findings based on code review and HTTP probes.*
