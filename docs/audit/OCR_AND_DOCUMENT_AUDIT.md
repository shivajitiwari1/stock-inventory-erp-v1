# OCR AND DOCUMENT AUDIT (Phase 0/1)

**Date:** 2026-12-19  
**Project:** Medhavya Stock Inventory ERP SaaS  

## 1. OCR Engine

- **Tesseract.js-data** (`@tesseract.js-data/eng`) configured.
- `ocrExtract.mjs` handles document digit recognition.
- Multi-page documents supported via `@vercel/blob`.
- Image preprocessing and confidence indicators not explicitly implemented; field extraction manual review required.

## 2. Document Management

- Upload via `/api/files/mrn`, `/files/grn`, `/files/receipts` using `@vercel/blob` cloud storage.
- MRN = Material Received Note, GRN = Goods Receipt Note.
- PDF/image uploads processed by Tesseract.
- Unique document numbers per company/year/financial year rollover.
- Duplicate detection in import/exports.
- Original documents preserved (gitignored private paths).

## 3. Supported Formats & Languages

- English and Hindi support if configured (not verified).
- Multi-page documents handled.

## 4. Known Issues

- No measured extraction accuracy with actual test samples.
- Manual correction step exists after OCR.

---

*All findings based on code inspection and HTTP probes.*
