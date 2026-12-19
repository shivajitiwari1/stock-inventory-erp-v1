# OCR User Guide

## Uploading a receipt

1. Go to **Warehouse Management → OCR Receipt Processing** (`/ocr`).
2. Choose the document type (MRN, GRN, PO, invoice…) and drag the scan into the
   upload box (or pick a file; on a phone the camera opens).
3. The document is queued. The local OCR worker (`node scripts/ocr-worker.mjs`)
   processes it and the status becomes **Review required**.

## Verifying extracted data

1. Click the document in the list.
2. The original scan is shown on the left; extracted fields and material lines
   on the right.
3. Fields marked in **red** have low confidence - compare them with the original
   carefully. Empty fields were not detected; they are never guessed.
4. Correct anything wrong. Supplier and material suggestions can be applied with
   one click. Each correction is recorded in the audit trail.
5. Add missing material lines or delete wrong ones.
6. Press **Save draft** as often as needed.
7. When everything matches the original, press **Mark verified**.

## Continuing to the MRN / GRN module

OCR only prepares data. After verification, enter the receipt in
**Goods Receipt Note (GRN)** (the MRN number is allocated on the same receipt
transaction) and follow the normal approval workflow. OCR never posts stock.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Status stuck at QUEUED | The worker is not running - start `node scripts/ocr-worker.mjs` |
| FAILED - scanned PDF | Upload the pages as images (JPEG/PNG) |
| FAILED - other | Press Reprocess (limited retries) or inspect the error text |
| "OCR module is not enabled" | Super Admin must enable OCR for the company in `/admin/ocr` |
| Poor handwriting results | Expected - Tesseract is a print-text engine; enter manually |
