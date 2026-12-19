# OCR Module Architecture

Local-only OCR for physical receipt digitisation. No external OCR service is used.

## Components

```
Browser (/ocr, /admin/ocr)
  -> Next.js route handlers (upload, list, detail, actions, stats, admin settings)
  -> Private storage  storage/ocr/<companyId>/<docId>-<name>.<ext>  (mode 0600)
  -> MariaDB          ocr_documents, ocr_jobs, ocr_settings, ocr_usage, ocr_corrections
  -> OCR worker       scripts/ocr-worker.mjs  (durable queue consumer)
        -> Tesseract (local WASM via tesseract.js) + bundled eng traineddata
        -> sharp (image preprocessing)
        -> pdfjs-dist (text-layer PDF extraction)
        -> lib/ocrExtract.mjs (shared field/line extraction)
```

## Processing pipeline

1. **Upload** (`POST /api/ocr/documents`): auth + RBAC (`ocr:add`), module enabled,
   not suspended, size/MIME/magic-byte validation, SHA-256 duplicate detection,
   storage quota, daily/monthly page quota. Original stored unmodified. One job
   row per document (`UNIQUE(documentId)` prevents duplicate processing).
2. **Worker** (`scripts/ocr-worker.mjs`): claims one `PENDING` job atomically
   (`PENDING -> PROCESSING` with lease), up to `OCR_WORKER_CONCURRENCY` (default 1).
3. **Preprocessing** (images): EXIF auto-orient, grayscale, normalisation via
   sharp, capped at 40 megapixels (decompression-bomb protection). The original
   file on disk is never modified.
4. **Recognition**: Tesseract WASM, English (Hindi available when the hin
   traineddata is provided). PDFs with a text layer are extracted directly via
   pdfjs-dist (max 50 pages).
5. **Extraction** (`lib/ocrExtract.mjs`): header fields (MRN/GRN/PO/bill/challan/
   gate/store/vehicle/GSTIN/date/supplier/project/warehouse/total) and material
   line items via conservative patterns. Nothing is invented - only text present
   in the OCR output is returned. Field confidence comes from word-level
   confidences when available, otherwise the page confidence (documented
   approximation). Values below 70% are flagged low-confidence.
6. **Review**: document becomes `REVIEW_REQUIRED`. A human edits fields/lines in
   the verification screen; each change is logged in `ocr_corrections`.
   `Mark verified` (permission `ocr:approve`, explicit confirmation, after
   review) sets `COMPLETED`.
7. **Continuation**: the verified data is used by the human in the existing
   MRN/GRN module. OCR never posts stock, approves ERP documents or bypasses
   maker-checker.

## Job states

`PENDING -> PROCESSING -> REVIEW_REQUIRED -> COMPLETED`
`PENDING -> PROCESSING -> PENDING` (retry, bounded by maxAttempts)
`PENDING/PROCESSING -> FAILED | CANCELLED`

Restart recovery: at worker start, `PROCESSING` jobs whose lease is older than
10 minutes return to `PENDING`. Timeout: `OCR_TIMEOUT_MS` (default 120 s).
Retries: max 3 automatic attempts, plus at most 2 manual reprocesses.

## Multi-company isolation

- Company identity always comes from the verified session/membership.
- Every OCR row carries `companyId`; every query filters by it.
- File downloads validate `storedPath + companyId` against `ocr_documents`.
- The worker processes jobs of any company but writes only to the job's own
  document rows; it never reads another company's files for a job.

## Resource bounds

- Worker concurrency (default 1), processing timeout, bounded retries.
- Upload size cap per company (`ocr_settings.maxUploadMb`, hard cap 50 MB).
- Storage quota, daily and monthly page quotas per company.
- Sharp input pixel cap prevents decompression bombs.
- PDF page cap (50) during text extraction.
- Uploads and API calls pass through the global/per-user/per-company/IP rate
  limits from `lib/costProtection.ts`.
