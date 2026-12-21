# Cost and Abuse Protection Report

Date: 2026-12-21
Project: stock-inventory-erp-v1
Status: REVIEWED IN CODE - not load-tested

## Controls present

- Per-user/company API admission control and rate limiting (`lib/rateLimit.ts`, `lib/costProtection.ts`).
- Login throttling and session expiry/revocation fields.
- Upload size caps, magic-byte validation, per-company storage quotas.
- OCR daily/monthly page quotas, subscription page limits, job retry cap (3), atomic duplicate prevention.
- Pagination capped at 100 rows.
- Private storage with short-lived signed URLs.
- Request size and origin checks.

## Not executed

Load/abuse tests, billing alert verification, emergency mitigation drill.
