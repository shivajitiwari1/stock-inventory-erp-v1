import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';

/** Import batch list with staged-line and exception counts. */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'dmr', 'view');

    const batches = await d1Query(
      `SELECT b.id, b.fileName, b.fileSha256, b.fileSize, b.status, b.importMode,
              b.operatorName, b.totalRows, b.validRows, b.warningRows, b.errorRows, b.createdAt,
              (SELECT COUNT(*) FROM dmr_import_exceptions e WHERE e.batchId = b.id) AS exceptionCount,
              (SELECT COUNT(*) FROM dmr_import_exceptions e WHERE e.batchId = b.id AND e.resolved = 1) AS resolvedCount
       FROM dmr_import_batches b
       WHERE b.companyId = ?
       ORDER BY b.createdAt DESC
       LIMIT 50`,
      // Single-company bootstrap deployment; multi-company scoping lands with memberships.
      [user.companyId]
    );

    return NextResponse.json({ batches });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
