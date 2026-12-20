import { NextRequest, NextResponse } from 'next/server';
import { query, tenantDB, failure, Rejection } from '@/lib/controlDb';
import { tenantActor } from '@/lib/session';
import { can } from '@/lib/rbac';
import { processOcrQueue } from '@/services/ocrService';
import type { RowDataPacket } from '@/lib/sql-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Secure OCR processing endpoint.
 *
 *  GET  - scheduled/queue runner. Requires `Authorization: Bearer <CRON_SECRET>`
 *         (Vercel Cron sends it automatically when CRON_SECRET is configured).
 *         Walks ready tenants and processes pending OCR jobs within a time budget.
 *  POST - company user trigger (tenant session + CSRF). Processes one pending job
 *         for the caller's own company only (optionally a specific documentId).
 */
function cronAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return request.headers.get('authorization') === `Bearer ${secret}`;
}

export async function GET(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const tenants = await query<RowDataPacket>(
      "select companyId, namespace from registry where provisioning = 'READY' order by companyId"
    );
    const budget = Math.max(10_000, Number(process.env.OCR_TIME_BUDGET_MS ?? 50_000));
    const deadline = Date.now() + budget;
    const results: unknown[] = [];
    for (const tenant of tenants) {
      if (Date.now() > deadline || results.length >= 5) break;
      const companyId = String(tenant.companyId);
      const db = await tenantDB(companyId, String(tenant.namespace));
      const processed = await processOcrQueue(db, {
        companyId,
        maxJobs: 2,
        timeBudgetMs: Math.max(5_000, deadline - Date.now()),
      });
      results.push(...processed);
    }
    return NextResponse.json({ ok: true, processed: results.length, results });
  } catch (err) {
    return failure(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await tenantActor(request);
    if (!ctx.modules.includes('ocr')) throw new Rejection(403, 'OCR module is not enabled');
    if (!can(ctx.user, 'ocr', 'edit')) throw new Rejection(403, 'Forbidden');

    const body = await request.json().catch(() => ({}));
    const documentId = typeof body?.documentId === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(body.documentId)
      ? body.documentId
      : undefined;

    const results = await processOcrQueue(ctx.db, {
      companyId: ctx.company.id,
      documentId,
      maxJobs: 1,
      timeBudgetMs: 55_000,
    });
    return NextResponse.json({
      ok: true,
      processed: results.length,
      results,
      message: results.length ? undefined : 'No pending OCR job to process.',
    });
  } catch (err) {
    return failure(err);
  }
}
