/**
 * Shared OCR engine - free and open source, no paid APIs.
 *
 *  - Images: sharp preprocessing (auto-orient, grayscale, normalize) then
 *    tesseract.js with the bundled `@tesseract.js-data/eng` traineddata.
 *  - PDFs: pdfjs-dist text-layer extraction. Scanned PDFs need page
 *    rendering (canvas binary), which is not available on serverless; those
 *    are reported as a permanent input error instead of retrying forever.
 *
 * Used by the Next.js OCR processing service and by the standalone worker.
 * All state lives in the caller's tenant schema; this module never touches
 * the database or decides tenancy.
 */
import path from 'node:path';
import os from 'node:os';
import sharp from 'sharp';
import { createWorker } from 'tesseract.js';
import { extractFields } from './ocrExtract.mjs';

const TESSDATA = path.join(process.cwd(), 'node_modules', '@tesseract.js-data', 'eng', '4.0.0_best_int');
const MAX_PDF_PAGES = Number(process.env.OCR_MAX_PDF_PAGES ?? 50);
const MAX_IMAGE_PIXELS = Number(process.env.OCR_MAX_IMAGE_PIXELS ?? 40_000_000);

let tesseractWorker = null;

/** Lazily creates (and reuses) one tesseract worker per process. */
async function getTesseract() {
  if (tesseractWorker) return tesseractWorker;
  tesseractWorker = await createWorker('eng', 1, {
    langPath: TESSDATA,
    cachePath: path.join(os.tmpdir(), 'tessdata-cache'),
    gzip: true,
    logger: () => {},
  });
  return tesseractWorker;
}

/** Releases the tesseract worker (tests and worker shutdown). */
export async function terminateEngine() {
  if (!tesseractWorker) return;
  const worker = tesseractWorker;
  tesseractWorker = null;
  await worker.terminate().catch(() => {});
}

/** Extracts the text layer of a PDF with pdfjs-dist (bounded page count). */
export async function extractPdfText(buf) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: true, isEvalSupported: false });
  const doc = await task.promise;
  try {
    let text = '';
    const maxPages = Math.min(doc.numPages, MAX_PDF_PAGES);
    for (let p = 1; p <= maxPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      text += content.items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : ' ') : '')).join('') + '\n';
      page.cleanup();
    }
    return { text, pages: doc.numPages, processedPages: maxPages };
  } finally {
    await task.destroy();
  }
}

/**
 * Runs OCR on one document buffer.
 * Returns { extraction, pages, confidence, text }.
 * Throws errors tagged `retryable:false` for permanent input problems.
 */
export async function ocrBuffer(buf, mimeType) {
  if (mimeType === 'application/pdf') {
    let pdf;
    try {
      pdf = await extractPdfText(buf);
    } catch {
      throw Object.assign(new Error('Malformed PDF could not be read'), { retryable: false });
    }
    if (pdf.text.replace(/\s+/g, '').length < 20) {
      throw Object.assign(
        new Error('Scanned PDF needs page rendering (not available on serverless) - upload the pages as images instead'),
        { retryable: false }
      );
    }
    return {
      extraction: extractFields(pdf.text, 90, []),
      pages: pdf.pages,
      confidence: 90,
      text: pdf.text,
    };
  }

  let preprocessed;
  try {
    preprocessed = await sharp(buf, { limitInputPixels: MAX_IMAGE_PIXELS })
      .rotate()
      .grayscale()
      .normalize()
      .toBuffer();
  } catch {
    throw Object.assign(new Error('Image could not be decoded'), { retryable: false });
  }

  const worker = await getTesseract();
  const { data } = await worker.recognize(preprocessed);
  const words = Array.isArray(data.words)
    ? data.words.map((w) => ({ text: w.text, confidence: w.confidence }))
    : [];
  const confidence = Math.round(Number(data.confidence ?? 0) * 10) / 10;
  return {
    extraction: extractFields(data.text ?? '', confidence, words),
    pages: 1,
    confidence,
    text: data.text ?? '',
  };
}
