# DMR Security Test Report

## Controls verified in code
- Authentication: all DMR APIs use tenantHandler; unauthenticated requests are rejected.
- Authorization: requirePermission(user, 'dmr', 'view'|'edit') on every DMR API; PATCH exceptions requires edit.
- Tenant isolation: every query filters by the companyId from the session context; no default company fallback.
- Navigation: DMR entries require the dmr module entitlement and permission.
- Uploads: browser preview validates extension, size and file magic; macros/formulas are never executed; original workbooks are private and read-only.
- Exports: CSV cells are escaped against formula injection (leading = + - @).
- SQL: parameterized queries throughout the DMR routes.

## Tested
- DMR pages 200 for an authorized company; API 403 observed when company access is unavailable.
- Production build type check.

## Not executed in this pass
- Cross-company API replay with two live sessions.
- Malicious workbook corpus (zip bombs, encrypted files).
- Rate-limit and CSRF negative tests.
These remain required before a security sign-off.
