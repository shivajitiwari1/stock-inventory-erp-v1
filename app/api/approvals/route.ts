import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser, handleApiError, parsePagination } from '@/lib/rbac';

/**
 * Approval inbox: pending requests plus history, company-scoped.
 * Query: ?status=PENDING|APPROVED|REJECTED|CANCELLED (optional), ?mine=1
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);

    const conditions: string[] = ['a.companyId = ?'];
    const params: (string | number)[] = [user.companyId];

    const status = sp.get('status');
    if (status === 'DECIDED') {
      conditions.push("a.status IN ('APPROVED', 'REJECTED', 'CANCELLED')");
    } else if (status && ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'].includes(status)) {
      conditions.push('a.status = ?');
      params.push(status);
    }
    if (sp.get('mine') === '1') {
      conditions.push('a.requestedBy = ?');
      params.push(user.id);
    }
    const docType = sp.get('docType');
    if (docType) {
      conditions.push('a.docType = ?');
      params.push(docType.toUpperCase().slice(0, 30));
    }

    const where = `WHERE ${conditions.join(' AND ')}`;

    const [{ total }] = await d1Query<{ total: number }>(
      `SELECT COUNT(*) AS total FROM approval_requests a ${where}`,
      params
    );

    const rows = await d1Query(
      `SELECT a.id, a.docType, a.docId, a.status, a.currentStep, a.requestedBy, a.requestedByName,
              a.createdAt, a.decidedAt,
              s.stepNo, s.requiredRole, s.decision AS stepDecision, s.approverName, s.comment,
              CASE a.docType
                WHEN 'MREQ' THEN (SELECT docNo FROM mreq_requests WHERE id = a.docId)
                WHEN 'PO'   THEN (SELECT docNo FROM purchase_orders WHERE id = a.docId)
                WHEN 'ADJ'  THEN (SELECT docNo FROM stock_adjustments WHERE id = a.docId)
                WHEN 'SI'   THEN (SELECT docNo FROM supplier_invoices WHERE id = a.docId)
                WHEN 'SI_VARIANCE' THEN (SELECT docNo FROM supplier_invoices WHERE id = a.docId)
                ELSE a.docId
              END AS docNo
       FROM approval_requests a
       LEFT JOIN approval_steps s ON s.requestId = a.id AND s.stepNo = a.currentStep
       ${where}
       ORDER BY (a.status = 'PENDING') DESC, a.createdAt DESC
       LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );

    return NextResponse.json({ rows, total, page, pageSize });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
