import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId, asDateString } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId } from '@/services/stockService';

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'gate-entry', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const conditions: string[] = ['g.companyId = ?'];
    const params: (string | number)[] = [user.companyId];

    const status = asString(sp.get('status'), 20);
    if (status) { conditions.push('g.status = ?'); params.push(status); }
    const poId = asId(sp.get('poId'));
    if (poId) { conditions.push('g.poId = ?'); params.push(poId); }
    const search = asString(sp.get('search'), 100);
    if (search) {
      conditions.push('(g.docNo LIKE ? OR g.vehicleNo LIKE ? OR g.supplierName LIKE ? OR g.challanNo LIKE ?)');
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern, pattern);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const [{ total }] = await d1Query<{ total: number }>(`SELECT COUNT(*) AS total FROM gate_entries g ${where}`, params);
    let rows;
    try {
      rows = await d1Query(`SELECT g.*, (SELECT COUNT(*) FROM gate_entry_attachments a WHERE a.gateEntryId = g.id AND a.companyId = g.companyId) AS attachmentCount FROM gate_entries g ${where} ORDER BY g.createdAt DESC LIMIT ? OFFSET ?`, [...params, pageSize, offset]);
    } catch {
      rows = await d1Query(`SELECT g.*, 0 AS attachmentCount FROM gate_entries g ${where} ORDER BY g.createdAt DESC LIMIT ? OFFSET ?`, [...params, pageSize, offset]);
    }

    return NextResponse.json({ rows, total, page, pageSize });
  } catch (err) {
    return handleApiError(err);
  }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'gate-entry', 'add');

    const body = await request.json();
    const poId = body.poId === undefined || body.poId === '' ? null : asId(body.poId);
    if (body.poId && !poId) return NextResponse.json({ error: 'Invalid poId' }, { status: 400 });

    const result = await withTransaction(async (conn) => {
      let supplierId: string | null = asId(body.supplierId);
      let supplierName: string | null = asString(body.supplierName, 255);

      if (poId) {
        const [poRows] = await conn.query<RowDataPacket[]>('SELECT id, supplierId, supplierName FROM purchase_orders WHERE id = ? AND companyId = ?', [poId, user.companyId]);
        const po = poRows[0];
        if (!po) throw Object.assign(new Error('Unknown purchase order'), { status: 400 });
        supplierId = po.supplierId;
        supplierName = po.supplierName;
      }

      const id = newId('gate');
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'GE', fiscalYear: fiscalYearFor(), prefix: 'GE-',
      });

      await conn.query(
        `INSERT INTO gate_entries
           (id, companyId, docNo, poId, supplierId, supplierName, entryDate, vehicleNo, driverName,
            transporterName, challanNo, billNo, materialSummary, status, remarks, createdBy, createdByName)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ENTERED', ?, ?, ?)`,
        [id, user.companyId, docNo, poId, supplierId, supplierName,
         asDateString(body.entryDate), asString(body.vehicleNo, 50), asString(body.driverName, 150),
         asString(body.transporterName, 150), asString(body.challanNo, 50), asString(body.billNo, 50),
         asString(body.materialSummary, 2000), asString(body.remarks, 1000), user.id, user.name]
      );

      // Project attribution: inherit from the linked PO, else use the explicit project.
      const resolvedProjectId = poId
        ? (await conn.query<RowDataPacket[]>('SELECT projectId FROM purchase_orders WHERE id = ? AND companyId = ?', [poId, user.companyId]))[0][0]?.projectId ?? null
        : asId(body.projectId);
      if (resolvedProjectId) {
        const [projRows] = await conn.query<RowDataPacket[]>('SELECT id FROM projects WHERE id = ? AND companyId = ?', [resolvedProjectId, user.companyId]);
        if (!projRows[0]) throw Object.assign(new Error('Unknown project'), { status: 400 });
        await conn.query('UPDATE gate_entries SET projectId = ? WHERE id = ? AND companyId = ?', [resolvedProjectId, id, user.companyId]);
      }

      const [row] = await conn.query<RowDataPacket[]>('SELECT * FROM gate_entries WHERE id = ?', [id]);
      return row[0];
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
