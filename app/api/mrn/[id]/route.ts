import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { getPool, d1Query, d1Run } from '@/lib/d1';
import type { RowDataPacket } from '@/lib/sql-types';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';

async function runGET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'mrn', 'view');
    const { id } = await params;

    const pool = getPool();
    
    const [mrnRows] = await pool.query<RowDataPacket[]>(
      `SELECT m.*, 
              (SELECT COUNT(*) FROM mrn_documents d WHERE d.mrnId = m.id) AS docCount
       FROM mrn_receipts m WHERE m.id = ? AND m.companyId = ?`,
      [id, user.companyId]
    );
    if (!mrnRows[0]) return NextResponse.json({ error: 'MRN not found' }, { status: 404 });

    const [items] = await pool.query<RowDataPacket[]>(
      `SELECT i.* FROM mrn_items i WHERE i.mrnId = ? ORDER BY i.createdAt`,
      [id]
    );

    const [documents] = await pool.query<RowDataPacket[]>(
      `SELECT d.* FROM mrn_documents d WHERE d.mrnId = ? ORDER BY d.uploadedAt`,
      [id]
    );

    return NextResponse.json({ ...mrnRows[0], items, documents });
  } catch (err) {
    return handleApiError(err);
  }
}

async function runPATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'mrn', 'edit');
    const { id } = await params;
    const body = await request.json();

    const allowedFields = ['projectSite', 'gateEntryNo', 'challanNo', 'billNo', 'vehicleNo', 'receivedBy', 'inspectedBy', 'receiptDate', 'mrnDate', 'billDate', 'storeEntryNo', 'projectName', 'projectAddress', 'remarks'] as const;
    const updates: string[] = [];
    const values: unknown[] = [];

    for (const key of allowedFields) {
      if (key in body) {
        updates.push(`${key} = ?`);
        values.push(body[key]);
      }
    }

    if (!updates.length) return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });

    values.push(id, user.companyId);
    await d1Query(
      `UPDATE mrn_receipts SET ${updates.join(', ')}, updatedAt = NOW() WHERE id = ? AND companyId = ? AND status = 'DRAFT'`,
      values
    );

    const mrnRows2 = await d1Query('SELECT * FROM mrn_receipts WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json(mrnRows2[0]);
  } catch (err) {
    return handleApiError(err);
  }
}

async function runDELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'mrn', 'delete');
    const { id } = await params;

    const result = await d1Run(
      `DELETE FROM mrn_receipts WHERE id = ? AND companyId = ? AND status = 'DRAFT'`,
      [id, user.companyId]
    );
    if (!(result as { affectedRows?: number }).affectedRows) return NextResponse.json({ error: 'MRN not found or not deletable' }, { status: 404 });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const PATCH=tenantHandler(runPATCH)
export const DELETE=tenantHandler(runDELETE)