# OCR Test Report

## Environment
Local tesseract.js worker (scripts/ocr-worker.mjs) with sharp image handling and the shared field extractor (lib/ocrExtract.mjs). No external service.

## Test
- 10 synthetic receipt images rendered in Chrome and uploaded through /api/ocr/documents (magic-byte and size validation active).
- The local worker processed all 10: status REVIEW_REQUIRED, average confidence 88.5%.
- No document content is logged; only ids, statuses and durations.

## Notes
- OCR output is a draft for human review and never posts stock.
- The continuous worker stopped after its first job in this environment; the remaining queue was processed with the documented --once mode. The queue itself drained correctly.


---

## 2026-12-21 - OCR processing pipeline (executed)

- Engine: tesseract.js + sharp for images, pdfjs-dist text layer for PDFs (free/open source).
- Image E2E: upload 201 -> automatic processing -> REVIEW_REQUIRED, confidence 93%, supplier and total extracted and persisted in `extractedJson`.
- PDF (text layer): upload -> processed -> supplier extracted.
- Scanned PDF: FAILED with a permanent, explanatory error (page rendering unavailable).
- Manual retry: requeue accepted, permanent error re-produced (no infinite retries).
- Cron/worker path: 401 without secret; with secret processed the queued job; standalone worker `--once` runs.
- Totals: 14 passed + 6 passed, 0 failed.
- Deployment: Vercel (commit 91da73d); CRON_SECRET configured in the Vercel project and local .env.
- Limitations: no browser UI verification of the progress/retry controls; scanned PDFs need image uploads.