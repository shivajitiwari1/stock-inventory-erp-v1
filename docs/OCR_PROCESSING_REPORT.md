# OCR Processing - Implementation and Test Report

Date: 2026-12-20
Status: **Implemented and verified locally** (text extraction, DB persistence, automatic processing, cron path, retries). Browser UI verification pending. Not deployed.

## 1. Architecture

| Layer | File | Purpose |
|---|---|---|
| Shared engine | `lib/ocrEngine.mjs` | Pure OCR: sharp preprocessing + tesseract.js for images; pdfjs-dist text layer for PDFs. No DB, no tenancy logic. |
| Shared service | `services/ocrService.ts` | Queue processing per tenant: atomic claim, lease recovery, status transitions, retries, usage accounting, persistence. |
| Secure endpoint | `app/api/ocr/process/route.ts` | `GET` for cron/worker (Bearer `CRON_SECRET`); `POST` for company users (tenant session + CSRF + `ocr` module + `edit` permission). |
| Automatic trigger | `app/api/ocr/documents/route.ts` | After upload, `after()` processes the new document (disable with `OCR_INLINE_PROCESSING=0`). |
| Manual retry | `app/api/ocr/documents/[id]/route.ts` | `reprocess` action requeues, then processes after the response. |
| Standalone worker | `scripts/ocr-worker.mjs` | Thin poller of `/api/ocr/process`; runs on localhost, a VPS, or any container. |
| UI | `app/ocr/page.tsx` | Progress bar, attempt counter, live polling, "Process now"/"Retry OCR", extracted fields/lines. |

## 2. Status model and safety

- Document: `QUEUED -> PROCESSING -> REVIEW_REQUIRED -> COMPLETED` (failure: `FAILED`, user cancel: `CANCELLED`).
- Job: `PENDING -> PROCESSING -> REVIEW_REQUIRED`, retry back to `PENDING`, terminal `FAILED`.
- Retries: `maxAttempts` (schema default 3). Non-retryable errors (malformed PDF, scanned PDF, undecodable image) stop immediately with a clear message.
- Atomic locking: claim is `UPDATE ocr_jobs SET status='PROCESSING', attempts=attempts+1 ... WHERE id=? AND status='PENDING' AND attempts < maxAttempts`; only one caller sees `affectedRows=1`. Expired PROCESSING leases return to the queue after `OCR_LEASE_MINUTES` (default 15).
- Tenant isolation: every query is scoped by `companyId`; the service receives one tenant pool; storage keys must pass `ownsKey(companyId, storedPath)` before download.
- Documents stay in the private Supabase Storage bucket; OCR never posts stock or approves documents.

## 3. Vercel compatibility (verified before selecting the approach)

Verified in the actual runtime (Node.js, same Next.js server build):

- tesseract.js + bundled `@tesseract.js-data/eng` + sharp run in the Node runtime: **worker ready in 1.3s, 93% confidence, correct text, 1.5s total** for a 900x320 PNG.
- pdfjs-dist text extraction works on a generated text-layer PDF.

Known Vercel constraints (documented, not hidden):

| Constraint | Impact | Mitigation |
|---|---|---|
| 4.5MB request body limit | Large uploads fail at the edge | Existing 15MB app limit is unreachable on Vercel; keep documents small or use a non-serverless deployment |
| Function duration (maxDuration 60) | Very large documents can time out | Per-job timeout 45s, time budget 50s, lease recovery + retry |
| Cold start + wasm memory | First OCR slower | Worker reuse per process; bounded page/pixel limits |
| Hobby cron: once per day | Scheduled drain is daily | `vercel.json` daily cron at 02:30; Pro can run more often |
| Traineddata/wasm tracing | Files must ship in the function | `outputFileTracingIncludes` for `@tesseract.js-data/eng` and `tesseract.js-core` |

For heavy or continuous OCR, use the separate worker deployment (see `deploy/ocr-worker/Dockerfile`) against a long-running app deployment.

## 4. Test results (actual)

Environment: local production build (`next build` + `next start`), real Supabase project `istsylxeyaslswkfbbwp`, synthetic Acme tenant session, synthetic documents removed after each run.

### End-to-end, inline processing enabled - `14 passed, 0 failed`

- Image (PNG) upload -> 201 QUEUED; automatic processing -> REVIEW_REQUIRED; confidence > 0; supplier "QA Traders" and total "12500" extracted; raw text persisted in `extractedJson`.
- PDF (text layer) upload -> 201; OCR -> REVIEW_REQUIRED; supplier extracted.
- Scanned PDF (no text layer) -> FAILED with "Scanned PDF needs page rendering ... upload the pages as images instead".
- Manual retry (`reprocess`) accepted, then permanently failed again with the same non-retryable error.

### Cron / worker path (inline processing disabled) - `6 passed, 0 failed`

- Upload stays QUEUED/PENDING without inline processing.
- `GET /api/ocr/process` without secret -> 401.
- `GET /api/ocr/process` with `Bearer <CRON_SECRET>` -> processed >= 1, document reaches REVIEW_REQUIRED.
- Tenant `POST /api/ocr/process` returns a clean empty result when nothing is pending.
- `node scripts/ocr-worker.mjs --once` -> "processed 0 job(s)" (operational).

### Existing regression suite

- `node tests/web/api-read-audit.mjs` -> **116 passed, 0 failed**.
- `npx tsc --noEmit` -> clean. `npm run build` -> passed.

## 5. Remaining limitations

- Scanned/image-only PDFs are not OCR'd (requires rendering with a canvas binary); the user is told to upload page images. TIFF/WEBP depend on sharp decoding.
- No browser-level (Playwright) verification of the progress/retry UI in this pass - the underlying API responses it renders were verified.
- OCR accuracy depends on scan quality; output is always a draft for human review.
- No paid OCR API was introduced.

## 6. Deployment instructions

1. Vercel env: `CRON_SECRET` (required for the cron/worker endpoint), optionally `OCR_INLINE_PROCESSING=0` to rely only on cron/worker, `OCR_JOB_TIMEOUT_MS`, `OCR_TIME_BUDGET_MS`, `OCR_MAX_JOBS_PER_RUN`, `OCR_LEASE_MINUTES`, `OCR_MAX_PDF_PAGES`, `OCR_MAX_IMAGE_PIXELS`.
   `CRON_SECRET` is configured for the Vercel project (production + preview) and the same value is stored in the gitignored local `.env` for the standalone worker. Rotate it in both places together; never commit it.
2. `vercel.json` already schedules `/api/ocr/process` daily (Hobby limit). On Pro, change the schedule (e.g. every 10 minutes).
3. Standalone worker: `APP_URL=https://<deployment> CRON_SECRET=<secret> node scripts/ocr-worker.mjs` (or the Docker image in `deploy/ocr-worker/`).
4. The worker and the cron both call the same endpoint, so the processing logic is never duplicated.
