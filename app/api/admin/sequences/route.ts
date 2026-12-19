import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';

/**
 * Document sequence configuration for the caller's company.
 * Numbers are never editable (no reuse); only prefix/width can change.
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'settings', 'view');

    const rows = await d1Query(
      `SELECT id, docType, fiscalYear, prefix, nextNumber, width, updatedAt
       FROM document_sequences
       WHERE companyId = ?
       ORDER BY docType ASC, fiscalYear DESC`,
      [user.companyId]
    );

    return NextResponse.json(rows);
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
