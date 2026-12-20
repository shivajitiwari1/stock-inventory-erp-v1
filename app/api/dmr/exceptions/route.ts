import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';

/** List DMR import exceptions (reconciliation queue). */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'dmr', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);

    const conditions: string[] = ['e.batchId IN (SELECT b.id FROM dmr_import_batches b WHERE b.companyId = ?)'];
    const params: (string | number)[] = [user.companyId];

    const batchId = sp.get('batchId');
    if (batchId) { conditions.push('e.batchId = ?'); params.push(batchId); }

    const severity = sp.get('severity');
    if (severity) { conditions.push('e.severity = ?'); params.push(severity); }

    const code = sp.get('code');
    if (code) { conditions.push('e.code = ?'); params.push(code); }

    const resolved = sp.get('resolved');
    if (resolved === '0' || resolved === '1') { conditions.push('e.resolved = ?'); params.push(Number(resolved)); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const [{ total }] = await d1Query<{ total: number }>(
      `SELECT COUNT(*) AS total FROM dmr_import_exceptions e ${where}`,
      params
    );

    const exceptions = await d1Query(
      `SELECT e.id, e.batchId, e.severity, e.code, e.message, e.resolved, e.resolution,
              e.resolvedBy, e.resolvedAt, r.rowNumber, r.legacyMrnNo
       FROM dmr_import_exceptions e
       LEFT JOIN dmr_import_rows r ON r.id = e.rowId
       ${where}
       ORDER BY e.resolved ASC, e.severity DESC, r.rowNumber ASC
       LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );

    const summary = await d1Query(
      `SELECT code, severity, COUNT(*) AS count, SUM(CASE WHEN resolved = 1 THEN 1 ELSE 0 END) AS resolvedCount
       FROM dmr_import_exceptions GROUP BY code, severity ORDER BY count DESC`
    );

    return NextResponse.json({ exceptions, total, page, pageSize, summary });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Resolve one or more exceptions with a mandatory note. */
async function runPATCH(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'dmr', 'edit');

    const body = await request.json();
    const ids: string[] = Array.isArray(body.ids) ? body.ids.filter((i: unknown) => typeof i === 'string') : [];
    const resolution = typeof body.resolution === 'string' ? body.resolution.trim() : '';

    if (!ids.length || ids.length > 200) {
      return NextResponse.json({ error: 'Provide 1-200 exception ids' }, { status: 400 });
    }
    if (!resolution || resolution.length > 1000) {
      return NextResponse.json({ error: 'A resolution note is required (max 1000 chars)' }, { status: 400 });
    }

    const placeholders = ids.map(() => '?').join(',');
    const result = await d1Run(
      `UPDATE dmr_import_exceptions
       SET resolved = 1, resolution = ?, resolvedBy = ?, resolvedAt = NOW()
       WHERE id IN (${placeholders}) AND resolved = 0`,
      [resolution, user.id, ...ids]
    );

    return NextResponse.json({ resolved: result.changes });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const PATCH=tenantHandler(runPATCH)
