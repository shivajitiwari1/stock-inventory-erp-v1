# OCR Local Setup

## Installed components (this machine)

| Component | Version / location |
|---|---|
| tesseract.js | npm dependency (local Tesseract WASM engine) |
| @tesseract.js-data/eng | bundled English traineddata (`4.0.0_best_int`) - no runtime download |
| sharp | image preprocessing |
| pdfjs-dist | text-layer PDF extraction |

No system-wide Tesseract binary is required; the WASM engine runs inside Node.

## Running the worker

```powershell
# continuous (leave running next to the app)
node scripts/ocr-worker.mjs

# process at most one job (tests / manual runs)
node scripts/ocr-worker.mjs --once
```

Environment options:

| Variable | Default | Meaning |
|---|---|---|
| `OCR_WORKER_CONCURRENCY` | 1 | parallel jobs in one worker (1 recommended on small servers) |
| `OCR_TIMEOUT_MS` | 120000 | per-job processing timeout |
| `DB_HOST` / `DB_PORT` / `DB_NAME` / `DB_USER` / `DB_PASSWORD` | local values from `.env` | database connection (localhost only) |

## Enabling OCR per company

1. Sign in as Super Admin.
2. Open **Administration → OCR Module Settings** (`/admin/ocr`).
3. Tick **OCR enabled** for the company and set limits (monthly pages, daily
   pages, max upload MB, storage quota MB), then Save.
4. Upload documents at **Warehouse Management → OCR Receipt Processing** (`/ocr`).

## Language support

English is bundled and works offline. Hindi requires the `hin` traineddata
(large). Place `hin.traineddata.gz` in a local tessdata folder and extend the
worker's language setting (`eng+hin`). Not bundled by default to keep the
install light - documented limitation.

## Unsupported input (documented)

- **Scanned PDFs** need page rendering (poppler/canvas), which is not available
  locally; upload the pages as images instead. Text-layer PDFs are supported.
- **Handwritten** receipts are recognised poorly by Tesseract - the manual entry
  workflow in the MRN module remains the reliable path, and OCR output is always
  human-verified.
- Deskew of heavily rotated scans is not implemented (auto-orientation via EXIF
  only); re-scan or rotate the image before upload.
