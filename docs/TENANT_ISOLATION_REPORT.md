# Tenant Isolation Report

Date: 2026-12-21
Project: stock-inventory-erp-v1
Status: PASS for the executed checks; full matrix pending

## Design

Schema-per-company (`erp_tenant_<namespace>`), tenant resolved from the server-side session, one least-privilege runtime role, documents in a private bucket under the company prefix.

## Executed checks

| Check | Result |
|---|---|
| Company A user requests Company B attachment | 404 |
| Company A uploads to Company B GRN | 404 |
| QA tenant queries DMR reconciliation | 200, zero Acme rows |
| File key outside company prefix | 404 (`ownsKey`) |
| Path traversal in file route | 404 |
| Tenant header/body spoofing | Tenant is taken from the session; request bodies with companyId/tenantId are rejected by the handler |

## Not executed

A full two-company CRUD/token matrix across every API, cache isolation checks and suspended-company enforcement in the browser.
