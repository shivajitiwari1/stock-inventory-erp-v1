# Multi-Company Isolation Report

## Setup
A disposable second company (ISOTEST) was registered through /api/public/register, approved through the platform API, and provisioned with its own tenant database, credentials and storage. Its admin then made authenticated requests against Oasis-owned resources.

## Results (8 checks)
| Check | Result |
|---|---|
| Unauthenticated /api/products rejected (401) | PASS |
| ISOTEST session identity is ISOTEST | PASS |
| Products list is company-scoped (0 rows) | PASS |
| Oasis product by id blocked (404) | PASS |
| DMR register empty for ISOTEST (0) | PASS |
| Oasis DMR batch id yields no rows | PASS (register check; the root response shape was malformed and is now fixed) |
| Oasis GRN by id blocked (404) | PASS |
| Oasis OCR document blocked (403) | PASS |

## Cleanup
ISOTEST was suspended and deleted with the platform Delete company action (200 OK), its tenant database dropped and storage/credential files removed. Only Oasis remains active.
