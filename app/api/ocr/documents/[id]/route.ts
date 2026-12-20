import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse, after } from 'next/server';
import { processOcrQueue } from '@/services/ocrService';
import { getPool } from '@/lib/d1';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString } from '@/lib/validation';
import { newId } from '@/services/stockService';

type RouteContext = { params: Promise<{ id: string }> };

const MAX_JSON = 512 * 1024;

function sanitizeExtraction(raw: unknown, previous: Record<string, unknown>): Record<string, unknown> {
  const body = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const fields: Record<string, { value: string; confidence: number; lowConfidence: boolean }> = {};
  const prevFields = (previous.fields ?? {}) as Record<string, { confidence?: number }>;
  if (body.fields && typeof body.fields === 'object') {
    for (const [key, value] of Object.entries(body.fields as Record<string, unknown>)) {
      if (!/^[a-zA-Z0-9_]{1,50}$/.test(key)) continue;
      const v = typeof value === 'string' ? value : (value as { value?: unknown })?.value;
      const confidence = Number(prevFields[key]?.confidence ?? 0);
      fields[key] = { value: String(v ?? '').slice(0, 200), confidence, lowConfidence: confidence > 0 && confidence < 70 };
    }
  }
  const lines = Array.isArray(body.lines)
    ? body.lines.slice(0, 100).map((l) => {
        const line = l as Record<string, unknown>;
        const num = (v: unknown) => (v === '' || v === null || v === undefined ? null : Number(v));
        return {
          description: String(line.description ?? '').slice(0, 200),
          quantity: Number.isFinite(num(line.quantity)) ? num(line.quantity) : null,
          unit: line.unit ? String(line.unit).slice(0, 20) : null,
          rate: Number.isFinite(num(line.rate)) ? num(line.rate) : null,
          amount: Number.isFinite(num(line.amount)) ? num(line.amount) : null,
          confidence: Number(line.confidence ?? 0),
          lowConfidence: Boolean(line.lowConfidence),
        };
      })
    : [];
  return {
    docTypeGuess: typeof body.docTypeGuess === 'string' ? body.docTypeGuess.slice(0, 30) : previous.docTypeGuess ?? null,
    fields,
    lines,
    pageConfidence: Number(previous.pageConfidence ?? 0),
    rawText: String(previous.rawText ?? '').slice(0, 100_000),
    correctedByHuman: true,
  };
}

async function runGET(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'ocr', 'view');
    const { id } = await context.params;

    const [doc] = await d1Query<RowDataPacket>(
      `SELECT d.*, j.status AS jobStatus, j.attempts, j.maxAttempts, j.errorText AS jobError, j.progress
       FROM ocr_documents d LEFT JOIN ocr_jobs j ON j.documentId = d.id
       WHERE d.id = ? AND d.companyId = ?`,
      [id, user.companyId]
    );
    if (!doc) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const corrections = await d1Query(
      'SELECT fieldKey, oldValue, newValue, correctedBy, correctedAt FROM ocr_corrections WHERE documentId = ? ORDER BY correctedAt DESC LIMIT 100',
      [id]
    );
    return NextResponse.json({
      ...doc,
      extracted: doc.extractedJson ? JSON.parse(doc.extractedJson) : null,
      url: `/api/files/${doc.storedPath}`,
      corrections,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Actions: save | reprocess | review | cancel. Never posts stock or bypasses approvals. */
async function runPOST(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    const { id } = await context.params;
    const body = await request.json();
    const action = asString(body.action, 20);

    const pool = getPool();
    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM ocr_documents WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]
      );
      const doc = rows[0];
      if (!doc) throw Object.assign(new Error('Not found'), { status: 404 });

      if (action === 'save') {
        requirePermission(user, 'ocr', 'edit');
        if (['COMPLETED', 'CANCELLED'].includes(doc.status)) {
          throw Object.assign(new Error('Document is closed'), { status: 409 });
        }
        const previous = doc.extractedJson ? JSON.parse(doc.extractedJson) : {};
        const next = sanitizeExtraction(body.extracted, previous);
        const json = JSON.stringify(next);
        if (json.length > MAX_JSON) throw Object.assign(new Error('Extraction too large'), { status: 400 });

        // Log human corrections field by field.
        const prevFields = (previous.fields ?? {}) as Record<string, { value?: string }>;
        for (const [key, field] of Object.entries(next.fields as Record<string, { value: string }>)) {
          const oldValue = prevFields[key]?.value ?? '';
          if (oldValue !== field.value) {
            await conn.query(
              `INSERT INTO ocr_corrections (id, companyId, documentId, fieldKey, oldValue, newValue, correctedBy)
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
              [newId('ocrc'), user.companyId, id, key, oldValue.slice(0, 1000), field.value.slice(0, 1000), user.id]
            );
          }
        }
        await conn.query('UPDATE ocr_documents SET extractedJson = ? WHERE id = ?', [json, id]);
        return { saved: true };
      }

      if (action === 'reprocess') {
        requirePermission(user, 'ocr', 'edit');
        const [jobRows] = await conn.query<RowDataPacket[]>('SELECT * FROM ocr_jobs WHERE documentId = ? FOR UPDATE', [id]);
        const job = jobRows[0];
        if (!job) throw Object.assign(new Error('No OCR job for this document'), { status: 409 });
        if (job.status === 'PROCESSING') throw Object.assign(new Error('Job is currently processing'), { status: 409 });
        if (Number(job.attempts) >= Number(job.maxAttempts) + 2) {
          throw Object.assign(new Error('Retry limit reached - contact an administrator'), { status: 429 });
        }
        await conn.query(`UPDATE ocr_jobs SET status = 'PENDING', errorText = NULL, progress = 0, lockedAt = NULL, lockedBy = NULL WHERE id = ?`, [job.id]);
        await conn.query(`UPDATE ocr_documents SET status = 'QUEUED', errorText = NULL WHERE id = ?`, [id]);
        return { status: 'QUEUED' };
      }

      if (action === 'review') {
        requirePermission(user, 'ocr', 'approve');
        if (doc.status !== 'REVIEW_REQUIRED') {
          throw Object.assign(new Error('Only a document awaiting review can be verified'), { status: 409 });
        }
        if (body.confirmed !== true) {
          throw Object.assign(new Error('Explicit confirmation is required after checking the extracted data'), { status: 400 });
        }
        await conn.query(
          `UPDATE ocr_documents SET status = 'COMPLETED', reviewedBy = ?, reviewedAt = NOW() WHERE id = ?`,
          [user.id, id]
        );
        await conn.query(`UPDATE ocr_jobs SET status = 'COMPLETED' WHERE documentId = ?`, [id]);
        return { status: 'COMPLETED' };
      }

      if (action === 'cancel') {
        requirePermission(user, 'ocr', 'edit');
        if (['COMPLETED', 'CANCELLED'].includes(doc.status)) throw Object.assign(new Error('Already closed'), { status: 409 });
        await conn.query(`UPDATE ocr_documents SET status = 'CANCELLED' WHERE id = ?`, [id]);
        await conn.query(`UPDATE ocr_jobs SET status = 'CANCELLED' WHERE documentId = ? AND status IN ('PENDING','FAILED')`, [id]);
        return { status: 'CANCELLED' };
      }

      throw Object.assign(new Error('Unknown action'), { status: 400 });
    });

    // Manual retry: process the requeued job right after the response.
    if (action === 'reprocess' && process.env.OCR_INLINE_PROCESSING !== '0') {
      after(async () => {
        try {
          await processOcrQueue(pool, { companyId: user.companyId, documentId: id, maxJobs: 1, timeBudgetMs: 55_000 });
        } catch (err) {
          console.error('Inline OCR processing failed:', (err as Error)?.message);
        }
      });
    }

    return NextResponse.json(result);
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
