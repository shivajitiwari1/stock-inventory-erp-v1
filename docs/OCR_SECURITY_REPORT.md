# OCR Security Report

## Controls implemented

| Area | Control |
|---|---|
| Authentication / RBAC | Every OCR API requires a verified session; proxy route map (`/api/ocr` -> `ocr`, `/api/admin/ocr-settings` -> `settings`); per-handler `requirePermission` with actions view/add/edit/approve |
| Company isolation | `companyId` from membership on every query; cross-company document read and file download return 404 (tested) |
| File validation | Extension allowlist, MIME check, magic-byte signature check, size cap (company setting, hard cap 50 MB) - tested |
| Private storage | Files under `storage/ocr/<companyId>/` outside `public/`, mode 0600, served only through the authorized `/api/files` route after DB ownership validation |
| Path traversal | Stored path resolved against the storage root; `files` route rejects escapes and re-checks realpath containment |
| Duplicate detection | SHA-256 unique per company - tested (409) |
| Quotas | Storage, daily and monthly page quotas enforced server-side - tested (403 for disabled module; quota tests via settings) |
| Rate limiting | Global/per-user/per-company/IP limits and private no-store caching from the proxy layer |
| CSRF | Origin validation on unsafe methods (central proxy) |
| SQL injection | Parameterised queries only; all table/column identifiers are constants |
| XSS | OCR text rendered as plain text in React inputs/tables (auto-escaped); no HTML injection; JSON sanitised and length-capped on save |
| Malformed input | FormData parsing guarded; sharp pixel cap (40 MP) blocks decompression bombs; PDF text extraction caps pages at 50 and failures are reported without stack traces |
| Untrusted OCR content | Extraction is heuristic and additive-only from text; no OCR value can trigger stock posting, approvals or master-data creation |
| Worker isolation | Separate Node process, DB-only communication, no network listener; no shell execution anywhere in the pipeline |
| Error hygiene | User-facing errors are generic messages; document content is never logged (worker logs ids/status/durations only) |
| Audit | `ocr_corrections` records every human field change; uploads/reviews store actor ids and timestamps; stock posting is impossible from OCR code paths (verified by test) |

## Known gaps

- No local antivirus scanner is installed, so uploads are validated by type/signature only (the spec asks for scanning "where a suitable local scanner is available" - document this as unavailable).
- In-memory rate limits are single-process (documented in `lib/costProtection.ts`).
- OCR text itself can contain misleading strings (prompt-injection-style content); it is only ever displayed to a human, never executed.
