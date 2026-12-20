import {context as currentScope} from '@/lib/controlDb'
import {tenantHandler} from '@/lib/tenantHandler';
import {documentKey, putObject, removeObject} from '@/lib/storage';
import { NextRequest, NextResponse, after } from 'next/server';
import { processOcrQueue } from '@/services/ocrService';
import { getPool } from '@/lib/d1';
import path from 'path';
import crypto from 'crypto';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString } from '@/lib/validation';

const ALLOWED: Record<string, { mime: string; sig: number[] | 'riff' | 'tiff' }> = {
  '.jpg': { mime: 'image/jpeg', sig: [0xff, 0xd8, 0xff] },
  '.jpeg': { mime: 'image/jpeg', sig: [0xff, 0xd8, 0xff] },
  '.png': { mime: 'image/png', sig: [0x89, 0x50, 0x4e, 0x47] },
  '.webp': { mime: 'image/webp', sig: 'riff' },
  '.tif': { mime: 'image/tiff', sig: 'tiff' },
  '.tiff': { mime: 'image/tiff', sig: 'tiff' },
  '.pdf': { mime: 'application/pdf', sig: [0x25, 0x50, 0x44, 0x46] },
};

function matchesSignature(ext: string, buf: Buffer): boolean {
  const spec = ALLOWED[ext];
  if (!spec) return false;
  if (spec.sig === 'riff') {
    return buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  }
  if (spec.sig === 'tiff') {
    return (buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a) || (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00);
  }
  if (buf.length < spec.sig.length) return false;
  return spec.sig.every((b, i) => buf[i] === b);
}

interface OcrSettingsRow extends RowDataPacket {
  enabled: number; suspended: number; monthlyPageLimit: number; dailyPageLimit: number;
  maxUploadMb: number; storageQuotaMb: number;
}

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'ocr', 'view');
    const { page, pageSize, offset } = parsePagination(request.nextUrl.searchParams);

    const [{ total }] = await d1Query<{ total: number }>(
      'SELECT COUNT(*) AS total FROM ocr_documents WHERE companyId = ?', [user.companyId]
    );
    const rows = await d1Query(
      `SELECT d.id, d.fileName, d.mimeType, d.sizeBytes, d.docType, d.status, d.pages, d.confidence,
              d.errorText, d.uploadedByName, d.reviewedAt, d.createdAt,
              j.status AS jobStatus, j.attempts
       FROM ocr_documents d LEFT JOIN ocr_jobs j ON j.documentId = d.id
       WHERE d.companyId = ? ORDER BY d.createdAt DESC LIMIT ? OFFSET ?`,
      [user.companyId, pageSize, offset]
    );
    return NextResponse.json({ rows, total, page, pageSize });
  } catch (err) {
    return handleApiError(err);
  }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'ocr', 'add');

    const [settingsRow] = await d1Query<OcrSettingsRow>('SELECT * FROM ocr_settings WHERE companyId = ?', [user.companyId]);
    if (!settingsRow || settingsRow.enabled !== 1) {
      return NextResponse.json({ error: 'OCR module is not enabled for this company' }, { status: 403 });
    }
    if (settingsRow.suspended === 1) {
      return NextResponse.json({ error: 'OCR processing is suspended for this company' }, { status: 403 });
    }

    const maxBytes = Math.min(settingsRow.maxUploadMb, 50) * 1024 * 1024;
    // Reject oversized bodies before parsing multipart content.
    const declaredLength = Number(request.headers.get('content-length') ?? 0);
    if (declaredLength > maxBytes + 1024 * 1024) {
      return NextResponse.json({ error: `File too large (max ${settingsRow.maxUploadMb}MB)` }, { status: 400 });
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: 'Invalid or too large upload' }, { status: 400 });
    }
    const file = formData.get('file') as File | null;
    const docType = asString(formData.get('docType'), 30);
    if (!file) return NextResponse.json({ error: 'Missing file' }, { status: 400 });

    if (file.size <= 0 || file.size > maxBytes) {
      return NextResponse.json({ error: `File too large (max ${settingsRow.maxUploadMb}MB)` }, { status: 400 });
    }
    const ext = path.extname(file.name).toLowerCase();
    if (!ALLOWED[ext]) {
      return NextResponse.json({ error: 'Only PDF, JPG, JPEG, PNG, TIFF, WEBP allowed' }, { status: 400 });
    }
    const buf = Buffer.from(await file.arrayBuffer());
    if (!matchesSignature(ext, buf)) {
      return NextResponse.json({ error: 'File content does not match its extension' }, { status: 400 });
    }
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

    // Duplicate document detection (same company, same content).
    const [duplicate] = await d1Query('SELECT id FROM ocr_documents WHERE companyId = ? AND sha256 = ?', [user.companyId, sha256]);
    if (duplicate) {
      return NextResponse.json({ error: 'This document was already uploaded', duplicateId: duplicate.id }, { status: 409 });
    }

    let pages=1
    if(ext==='.pdf'){
      const pdf=await import('pdfjs-dist/legacy/build/pdf.mjs')
      const task=pdf.getDocument({data:new Uint8Array(buf),isEvalSupported:false} as Parameters<typeof pdf.getDocument>[0])
      const doc=await task.promise
      pages=doc.numPages
      await task.destroy()
      if(pages>50||pages<1)return NextResponse.json({error:'Maximum 50 pages per PDF'},{status:413})
    }
    const [reserved]=await d1Query("select coalesce(sum(pages),0) n from ocr_documents where createdAt>=date_trunc('month', utc_timestamp())")
    if(Number(reserved.n)+pages>Number(currentScope().terms.ocrPageLimit))return NextResponse.json({error:'Plan page limit reached'},{status:429})
    // Storage quota.
    const [storage] = await d1Query<RowDataPacket>('SELECT COALESCE(SUM(sizeBytes),0) AS used FROM ocr_documents WHERE companyId = ?', [user.companyId]);
    if (Number(storage.used) + buf.length > settingsRow.storageQuotaMb * 1024 * 1024) {
      return NextResponse.json({ error: 'OCR storage quota exceeded' }, { status: 429 });
    }

    // Daily / monthly page quotas (1 page reserved per document at upload).
    const [daily] = await d1Query<RowDataPacket>(
      'SELECT COALESCE(SUM(pages),0) AS used FROM ocr_usage WHERE companyId = ? AND usageDate = CURDATE()', [user.companyId]
    );
    if (Number(daily.used) + pages > settingsRow.dailyPageLimit) {
      return NextResponse.json({ error: 'Daily OCR page limit reached' }, { status: 429 });
    }
    const [monthly] = await d1Query<RowDataPacket>(
      "SELECT COALESCE(SUM(pages),0) AS used FROM ocr_usage WHERE companyId = ? AND usageDate >= date_trunc('month', utc_timestamp())", [user.companyId]
    );
    if (Number(monthly.used) + pages > settingsRow.monthlyPageLimit) {
      return NextResponse.json({ error: 'Monthly OCR page limit reached' }, { status: 429 });
    }

    const docId = `ocr_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const storedPath = documentKey(user.companyId, 'ocr', file.name);
    await putObject(storedPath, buf, ext);

    try {
      await withTransaction(async (conn) => {
        await conn.query(
          `INSERT INTO ocr_documents
             (id, companyId, fileName, storedPath, mimeType, sizeBytes, sha256, docType, status, pages, uploadedBy, uploadedByName)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'QUEUED', ?, ?, ?)`,
          [docId, user.companyId, file.name.slice(0, 255), storedPath,
           ALLOWED[ext].mime, buf.length, sha256, docType, pages, user.id, user.name]
        );
        await conn.query(
          `INSERT INTO ocr_jobs (id, companyId, documentId, status) VALUES (?, ?, ?, 'PENDING')`,
          [`ocrjob_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, user.companyId, docId]
        );
      });
    } catch (err) {
      await removeObject(storedPath).catch(() => {});
      throw err;
    }

    // Automatic processing after the upload response (queue is durable, so a
    // deployment without inline processing still drains via cron/worker).
    if (process.env.OCR_INLINE_PROCESSING !== '0') {
      const pool = getPool();
      after(async () => {
        try {
          await processOcrQueue(pool, { companyId: user.companyId, documentId: docId, maxJobs: 1, timeBudgetMs: 55_000 });
        } catch (err) {
          console.error('Inline OCR processing failed:', (err as Error)?.message);
        }
      });
    }

    return NextResponse.json({
      id: docId, fileName: file.name, mimeType: ALLOWED[ext].mime, sizeBytes: buf.length,
      sha256, status: 'QUEUED', url: `/api/files/${storedPath}`,
    }, { status: 201 });
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'ER_DUP_ENTRY' || code === '23505') return NextResponse.json({ error: 'This document was already uploaded' }, { status: 409 });
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
