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
