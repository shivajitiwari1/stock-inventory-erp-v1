import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { validateAndComputeDmr, DMR_EDITABLE_STATUSES } from '@/lib/dmrManual';
import { resolveDmrMasters, assertNoDuplicateDmrReceipt, writeDmrAudit, fetchDmrProductLookup } from '@/lib/dmrEntriesDb';
import { validateInventoryClassification, applyInventoryClassificationColumns } from '@/lib/inventoryClassification';
import { asId } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId } from '@/services/stockService';
import { removeObject } from '@/lib/storage';
import { isDmrMaker } from '@/lib/dmrApproval';

type RouteContext = { params: Promise<{ id: string }> };

async function loadEntry(companyId: string, id: string) {
  const [entry] = await d1Query('SELECT * FROM dmr_entries WHERE id = ? AND companyId = ?', [id, companyId]);
  return entry as Record<string, unknown> | undefined;
}

async function runGET(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'dmr', 'view');
    const { id } = await context.params;

    const entry = await loadEntry(user.companyId, id);
    if (!entry) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const items = await d1Query('SELECT * FROM dmr_entry_items WHERE entryId = ? ORDER BY lineNo ASC', [id]);
    const documents = await d1Query(
      `SELECT id, category, fileName, storedPath, mimeType, sizeBytes, uploadedByName, createdAt
       FROM transaction_documents WHERE companyId = ? AND entityType = 'dmr' AND entityId = ? ORDER BY createdAt DESC`,
      [user.companyId, id],
    ).catch(() => []);
    const history = await d1Query(
      `SELECT id, action, userId, userName, changes, timestamp, details FROM audit_logs
       WHERE companyId = ? AND entityType = 'dmr_entry' AND entityId = ? ORDER BY timestamp DESC LIMIT 50`,
      [user.companyId, id],
    ).catch(() => []);

    return NextResponse.json({ ...entry, items, documents, history });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Edit a DRAFT/REJECTED manual entry. Approved/submitted records are locked. */
async function runPUT(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'dmr', 'edit');
    const { id } = await context.params;

    const existing = await loadEntry(user.companyId, id);
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (!DMR_EDITABLE_STATUSES.has(String(existing.status))) {
      return NextResponse.json({ error: `Only DRAFT or REJECTED entries can be edited (status ${existing.status})` }, { status: 409 });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const productLookup = await fetchDmrProductLookup(user.companyId, body.items);
    const { errors, computed } = validateAndComputeDmr(body, productLookup);
    if (!computed) return NextResponse.json({ error: 'Validation failed', fieldErrors: errors }, { status: 400 });

    // Classification: explicit values win; missing fields are inherited from
    // the linked GRN, then its PO.
    let inheritedClassification: Record<string, unknown> | null = null;
    const linkedGrnId = asId(body.grnId);
    const linkedPoId = asId(body.poId);
    if (linkedGrnId) {
      const [grnClass] = await d1Query(
        'SELECT projectId, departmentId, workLocationId, costCentreId FROM grn_receipts WHERE id = ? AND companyId = ?',
        [linkedGrnId, user.companyId],
      ).catch(() => []);
      if (grnClass) inheritedClassification = grnClass as Record<string, unknown>;
    }
    if (!inheritedClassification && linkedPoId) {
      const [poClass] = await d1Query(
        'SELECT projectId, departmentId, workLocationId, costCentreId FROM purchase_orders WHERE id = ? AND companyId = ?',
        [linkedPoId, user.companyId],
      ).catch(() => []);
      if (poClass) inheritedClassification = poClass as Record<string, unknown>;
    }
    const inherit = (field: 'projectId' | 'departmentId' | 'workLocationId' | 'costCentreId') => {
      const value = inheritedClassification?.[field];
      return value ? String(value) : null;
    };
    const classification = await validateInventoryClassification(user.companyId, {
      projectId: asId(body.projectId) ?? inherit('projectId'),
      departmentId: asId(body.departmentId) ?? inherit('departmentId'),
      workLocationId: asId(body.workLocationId) ?? inherit('workLocationId'),
      costCentreId: asId(body.costCentreId) ?? inherit('costCentreId'),
    });
    const masterErrors = await resolveDmrMasters(user.companyId, computed);
    const dupErrors = Object.keys(masterErrors).length ? {} : await assertNoDuplicateDmrReceipt(user.companyId, computed, id);
    const allErrors = { ...masterErrors, ...dupErrors };
    if (Object.keys(allErrors).length) {
      return NextResponse.json({ error: 'Validation failed', fieldErrors: allErrors }, { status: 400 });
    }

    const h = computed.header;
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';

    await withTransaction(async (conn) => {
      const entrySource = h.grnId ? 'GRN_MRN_LINKED' : String(existing.entrySource ?? 'MANUAL');
      await conn.query(
        `UPDATE dmr_entries SET
           projectId = ?, projectName = ?, warehouseId = ?, warehouseName = ?, storeEntryNo = ?,
           entryDate = ?, mrnNo = ?, mrnDate = ?, grnId = ?, grnNo = ?, poId = ?, poNo = ?,
           materialReceiptDate = ?, gateEntryNo = ?, supplierId = ?, supplierName = ?, billNo = ?,
           billDate = ?, challanNo = ?, challanDate = ?, vehicleNo = ?, receivedBy = ?,
           inspectedBy = ?, department = ?, remarks = ?, subtotal = ?, discountAmount = ?,
           taxableAmount = ?, taxAmount = ?, freightAmount = ?, totalAmount = ?, entrySource = ?,
           updatedBy = ?, version = version + 1, rejectionReason = NULL, rejectedBy = NULL, rejectedAt = NULL
         WHERE id = ? AND companyId = ?`,
        [h.projectId, h.projectName ?? null, h.warehouseId, h.warehouseName ?? null, h.storeEntryNo,
         h.entryDate, h.mrnNo, h.mrnDate, h.grnId, h.grnNo ?? null, h.poId, h.poNo ?? null,
         h.materialReceiptDate, h.gateEntryNo, h.supplierId, h.supplierName, h.billNo,
         h.billDate, h.challanNo, h.challanDate, h.vehicleNo, h.receivedBy,
         h.inspectedBy, h.department, h.remarks, computed.subtotal, computed.discountAmount,
         computed.taxableAmount, computed.taxAmount, computed.freightAmount, computed.totalAmount, entrySource,
         user.id, id, user.companyId],
      );

      await conn.query('DELETE FROM dmr_entry_items WHERE entryId = ?', [id]);
      for (let i = 0; i < computed.items.length; i++) {
        const item = computed.items[i];
        await conn.query(
          `INSERT INTO dmr_entry_items
             (id,companyId,entryId,lineNo,productId,productCode,materialName,description,category,
              qty,uom,rate,discountPercent,discountAmount,taxableAmount,taxPercent,taxAmount,totalAmount,remarks)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [newId('dmri'), user.companyId, id, i + 1, item.productId, item.productCode, item.materialName,
           item.description, item.category, item.qty, item.uom, item.rate, item.discountPercent,
           item.discountAmount, item.taxableAmount, item.taxPercent, item.taxAmount, item.totalAmount, item.remarks],
        );
      }

      await applyInventoryClassificationColumns(conn, 'dmr_entries', id, user.companyId, { ...classification, projectId: h.projectId ?? classification.projectId });
      await writeDmrAudit(conn, {
        companyId: user.companyId, action: 'UPDATE', entityId: id, userId: user.id, userName: user.name,
        details: `DMR ${existing.docNo} updated`, ip,
        changes: { totalAmount: { from: String(existing.totalAmount ?? ''), to: computed.totalAmount } },
      });
    });

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    const pg = err as { code?: string; constraint?: string };
    if (pg.code === '23505' || pg.constraint === 'uq_dmr_entries_live_grn') {
      return NextResponse.json({ error: 'Validation failed', fieldErrors: { grnId: 'This GRN is already mapped to another live DMR entry' } }, { status: 409 });
    }
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

/** Delete a DRAFT entry only. Attachments are removed from storage only when unreferenced elsewhere. */
async function runDELETE(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'dmr', 'delete');
    const { id } = await context.params;

    const existing = await loadEntry(user.companyId, id);
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (String(existing.status) !== 'DRAFT') {
      return NextResponse.json({ error: 'Only DRAFT entries can be deleted' }, { status: 409 });
    }

    const docs = await d1Query<{ id: string; storedPath: string }>(
      `SELECT id, storedPath FROM transaction_documents WHERE companyId = ? AND entityType = 'dmr' AND entityId = ?`,
      [user.companyId, id],
    ).catch(() => []);

    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    await withTransaction(async (conn) => {
      await conn.query('DELETE FROM transaction_documents WHERE companyId = ? AND entityType = \'dmr\' AND entityId = ?', [user.companyId, id]);
      await conn.query('DELETE FROM dmr_entries WHERE id = ? AND companyId = ?', [id, user.companyId]); // items cascade
      await writeDmrAudit(conn, {
        companyId: user.companyId, action: 'DELETE', entityId: id, userId: user.id, userName: user.name,
        details: `DMR ${existing.docNo} deleted (draft)`, ip,
      });
    });

    for (const doc of docs) {
      const stillUsed =
        (await d1Query('SELECT id FROM transaction_documents WHERE storedPath = ? AND companyId = ? LIMIT 1', [doc.storedPath, user.companyId]).catch(() => [])).length > 0 ||
        (await d1Query('SELECT id FROM receipt_attachments WHERE storedPath = ? AND companyId = ? LIMIT 1', [doc.storedPath, user.companyId]).catch(() => [])).length > 0 ||
        (await d1Query('SELECT id FROM gate_entry_attachments WHERE storedPath = ? AND companyId = ? LIMIT 1', [doc.storedPath, user.companyId]).catch(() => [])).length > 0;
      if (!stillUsed) await removeObject(doc.storedPath).catch(() => {});
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

/**
 * Workflow actions via POST { action }:
 *  - submit:  DRAFT/REJECTED -> SUBMITTED (edit permission)
 *  - approve: SUBMITTED -> APPROVED (approve permission)
 *  - reject:  SUBMITTED -> REJECTED with mandatory reason (approve permission)
 *  - cancel:  DRAFT/SUBMITTED -> CANCELLED (cancel/delete permission)
 *  - convert-to-grn: APPROVED + unlinked -> creates a DRAFT GRN (stock NOT posted)
 */
async function runPOST(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    const { id } = await context.params;
    const body = (await request.json()) as Record<string, unknown>;
    const action = String(body.action ?? '');
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';

    if (action === 'submit') requirePermission(user, 'dmr', 'edit');
    else if (action === 'approve' || action === 'reject') requirePermission(user, 'dmr', 'approve');
    else if (action === 'cancel') requirePermission(user, 'dmr', 'delete');
    else if (action === 'convert-to-grn') { requirePermission(user, 'dmr', 'edit'); requirePermission(user, 'grn', 'add'); }
    else return NextResponse.json({ error: 'Unknown action' }, { status: 400 });

    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM dmr_entries WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId],
      );
      const entry = rows[0] as Record<string, unknown> | undefined;
      if (!entry) throw Object.assign(new Error('Not found'), { status: 404 });
      const status = String(entry.status);
      if ((action === 'approve' || action === 'reject') && isDmrMaker(entry, user.id)) {
        throw Object.assign(new Error('Maker-checker: another authorized user must approve or reject this entry'), { status: 403 });
      }

      if (action === 'submit') {
        if (!DMR_EDITABLE_STATUSES.has(status)) throw Object.assign(new Error(`Entry in status ${status} cannot be submitted`), { status: 409 });
        await conn.query('UPDATE dmr_entries SET status = \'SUBMITTED\', submittedBy = ?, submittedAt = NOW(), rejectionReason = NULL WHERE id = ?', [user.id, id]);
        await writeDmrAudit(conn, { companyId: user.companyId, action: 'SUBMIT', entityId: id, userId: user.id, userName: user.name, details: `DMR ${entry.docNo} submitted`, ip, changes: { status: { from: status, to: 'SUBMITTED' } } });
        return { status: 'SUBMITTED' };
      }

      if (action === 'approve') {
        if (status !== 'SUBMITTED') throw Object.assign(new Error(`Only SUBMITTED entries can be approved (status ${status})`), { status: 409 });
        if (String(entry.createdBy ?? '') === user.id) throw Object.assign(new Error('Self-approval is not allowed'), { status: 403 });
        await conn.query('UPDATE dmr_entries SET status = \'APPROVED\', approvedBy = ?, approvedAt = NOW(), rejectionReason = NULL WHERE id = ?', [user.id, id]);
        await writeDmrAudit(conn, { companyId: user.companyId, action: 'APPROVE', entityId: id, userId: user.id, userName: user.name, details: `DMR ${entry.docNo} approved`, ip, changes: { status: { from: status, to: 'APPROVED' } } });
        return { status: 'APPROVED' };
      }

      if (action === 'reject') {
        if (status !== 'SUBMITTED') throw Object.assign(new Error(`Only SUBMITTED entries can be rejected (status ${status})`), { status: 409 });
        const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 1000) : '';
        if (!reason) throw Object.assign(new Error('Rejection reason is required'), { status: 400 });
        await conn.query('UPDATE dmr_entries SET status = \'REJECTED\', rejectedBy = ?, rejectedAt = NOW(), rejectionReason = ? WHERE id = ?', [user.id, reason, id]);
        await writeDmrAudit(conn, { companyId: user.companyId, action: 'REJECT', entityId: id, userId: user.id, userName: user.name, details: `DMR ${entry.docNo} rejected: ${reason}`, ip, changes: { status: { from: status, to: 'REJECTED' } } });
        return { status: 'REJECTED' };
      }

      if (action === 'cancel') {
        if (!['DRAFT', 'SUBMITTED'].includes(status)) throw Object.assign(new Error(`Entry in status ${status} cannot be cancelled`), { status: 409 });
        await conn.query('UPDATE dmr_entries SET status = \'CANCELLED\', cancelledBy = ?, cancelledAt = NOW() WHERE id = ?', [user.id, id]);
        await writeDmrAudit(conn, { companyId: user.companyId, action: 'CANCEL', entityId: id, userId: user.id, userName: user.name, details: `DMR ${entry.docNo} cancelled`, ip, changes: { status: { from: status, to: 'CANCELLED' } } });
        return { status: 'CANCELLED' };
      }

      // convert-to-grn
      if (entry.grnId) throw Object.assign(new Error('Entry is already linked to a GRN'), { status: 409 });
      if (status !== 'APPROVED') throw Object.assign(new Error('Only APPROVED entries can be converted to a draft GRN'), { status: 409 });

      const [itemRows] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM dmr_entry_items WHERE entryId = ? ORDER BY lineNo ASC', [id],
      );
      const items = itemRows as Record<string, unknown>[];
      const missingProduct = items.filter((i) => !i.productId);
      if (missingProduct.length) {
        throw Object.assign(new Error(`Lines ${missingProduct.map((i) => i.lineNo).join(', ')} have no product master record; map them before converting to GRN`), { status: 400 });
      }

      const poId = entry.poId ? String(entry.poId) : null;
      if (poId) {
        const [poRows] = await conn.query<RowDataPacket[]>('SELECT id, status FROM purchase_orders WHERE id = ? AND companyId = ?', [poId, user.companyId]);
        const po = poRows[0];
        if (!po) throw Object.assign(new Error('Linked PO not found'), { status: 400 });
        if (!['ISSUED', 'PARTIAL_RECEIVED'].includes(String(po.status))) {
          throw Object.assign(new Error(`PO is not open for receipt (status ${po.status})`), { status: 409 });
        }
      }

      const grnId = newId('grn');
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'GRN', fiscalYear: fiscalYearFor(), prefix: 'GRN-',
      });
      await conn.query(
        `INSERT INTO grn_receipts
           (id,companyId,docNo,mrnNo,mrnDate,billDate,storeEntryNo,projectName,poId,supplierId,supplierName,
            warehouseId,projectSite,gateEntryNo,challanNo,billNo,vehicleNo,receivedBy,inspectedBy,receiptDate,status,createdBy,remarks)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'DRAFT',?,?)`,
        [grnId, user.companyId, docNo, entry.mrnNo ?? null, entry.mrnDate ?? null, entry.billDate ?? null,
         entry.storeEntryNo ?? null, entry.projectName ?? null, poId, entry.supplierId ?? null, entry.supplierName ?? null,
         entry.warehouseId, entry.projectName ?? null, entry.gateEntryNo ?? null, entry.challanNo ?? null,
         entry.billNo ?? null, entry.vehicleNo ?? null, entry.receivedBy ?? null, entry.inspectedBy ?? null,
         entry.materialReceiptDate ?? null, user.id, String(entry.remarks ?? `Converted from DMR ${entry.docNo}`)],
      );
      await conn.query('UPDATE grn_receipts SET projectId = ? WHERE id = ? AND companyId = ?', [entry.projectId ?? null, grnId, user.companyId]);

      for (const item of items) {
        await conn.query(
          `INSERT INTO grn_items
             (id,grnId,poItemId,productId,productName,unit,orderedQty,previousReceivedQty,
              receivedQty,acceptedQty,rejectedQty,damagedQty,rate)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [newId('grni'), grnId, null, item.productId, item.materialName, item.uom ?? 'PCS', 0, 0,
           item.qty, item.qty, 0, 0, item.rate],
        );
      }

      await conn.query(
        'UPDATE dmr_entries SET grnId = ?, grnNo = ?, entrySource = \'GRN_MRN_LINKED\' WHERE id = ?',
        [grnId, docNo, id],
      );
      await writeDmrAudit(conn, {
        companyId: user.companyId, action: 'CONVERT_TO_GRN', entityId: id, userId: user.id, userName: user.name,
        details: `DMR ${entry.docNo} converted to draft GRN ${docNo} (stock not posted)`, ip,
        changes: { grnId: { from: null, to: grnId }, grnNo: { from: null, to: docNo } },
      });
      return { status, grnId, grnNo: docNo };
    });

    return NextResponse.json(result);
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

export const GET = tenantHandler(runGET);
export const PUT = tenantHandler(runPUT);
export const DELETE = tenantHandler(runDELETE);
export const POST = tenantHandler(runPOST);
