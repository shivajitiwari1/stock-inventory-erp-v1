import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';

/** OCR usage for the caller's company (quota utilisation, storage, job states). */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'ocr', 'view');

    const [settings] = await d1Query<RowDataPacket>('SELECT enabled, suspended, monthlyPageLimit, dailyPageLimit, maxUploadMb, storageQuotaMb FROM ocr_settings WHERE companyId = ?', [user.companyId]);
    const [today] = await d1Query<RowDataPacket>('SELECT COALESCE(SUM(pages),0) AS used FROM ocr_usage WHERE companyId = ? AND usageDate = CURDATE()', [user.companyId]);
    const [month] = await d1Query<RowDataPacket>("SELECT COALESCE(SUM(pages),0) AS used FROM ocr_usage WHERE companyId = ? AND usageDate >= DATE_FORMAT(CURDATE(), '%Y-%m-01')", [user.companyId]);
    const [storage] = await d1Query<RowDataPacket>('SELECT COALESCE(SUM(sizeBytes),0) AS used, COUNT(*) AS documents FROM ocr_documents WHERE companyId = ?', [user.companyId]);
    const byStatus = await d1Query('SELECT status, COUNT(*) AS cnt FROM ocr_documents WHERE companyId = ? GROUP BY status', [user.companyId]);
    const jobs = await d1Query('SELECT status, COUNT(*) AS cnt FROM ocr_jobs WHERE companyId = ? GROUP BY status', [user.companyId]);

    return NextResponse.json({
      settings: settings ?? null,
      usage: {
        todayPages: Number(today?.used ?? 0),
        monthPages: Number(month?.used ?? 0),
        storageBytes: Number(storage?.used ?? 0),
        documents: Number(storage?.documents ?? 0),
      },
      byStatus, jobs,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
