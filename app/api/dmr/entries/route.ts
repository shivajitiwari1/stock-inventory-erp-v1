import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { validateAndComputeDmr } from '@/lib/dmrManual';
import { resolveDmrMasters, assertNoDuplicateDmrReceipt, writeDmrAudit, buildDmrListFilters, DMR_LIST_SELECT, fetchDmrProductLookup } from '@/lib/dmrEntriesDb';
import { validateInventoryClassification, applyInventoryClassificationColumns } from '@/lib/inventoryClassification';
import { asId } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId } from '@/services/stockService';

/** Manual DMR register list: server-side filtering, sorting and pagination. Never touches stock. */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'dmr', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const { conditions, params, sortSql } = buildDmrListFilters(user.companyId, sp);
    const where = `WHERE ${conditions.join(' AND ')}`;

    const [{ total }] = await d1Query<{ total: number }>(
      `SELECT COUNT(*) AS total FROM dmr_entries e ${where}`, params,
    );
    let rows;
    try {
      rows = await d1Query(
        `SELECT ${DMR_LIST_SELECT} FROM dmr_entries e ${where} ORDER BY ${sortSql} LIMIT ? OFFSET ?`,
        [...params, pageSize, offset],
      );
    } catch {
      // transaction_documents may not exist on schemas predating 0029.
      rows = await d1Query(
        `SELECT e.*, (SELECT COUNT(*) FROM dmr_entry_items i WHERE i.entryId = e.id) AS itemCount, 0 AS attachmentCount, (SELECT i.materialName FROM dmr_entry_items i WHERE i.entryId = e.id ORDER BY i.lineNo ASC LIMIT 1) AS firstMaterialName, (SELECT COALESCE(SUM(i.qty),0) FROM dmr_entry_items i WHERE i.entryId = e.id) AS totalQty, (SELECT i.uom FROM dmr_entry_items i WHERE i.entryId = e.id ORDER BY i.lineNo ASC LIMIT 1) AS firstUom FROM dmr_entries e ${where} ORDER BY ${sortSql} LIMIT ? OFFSET ?`,
        [...params, pageSize, offset],
      );
    }
    return NextResponse.json({ rows, total, page, pageSize });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Create a manual DMR entry (DRAFT, or SUBMITTED when body.submit is true). Stock is never posted here. */
async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'dmr', 'add');

    const body = (await request.json()) as Record<string, unknown>;
    const productLookup = await fetchDmrProductLookup(user.companyId, body.items);
    const { errors, computed } = validateAndComputeDmr(body, productLookup);
    if (errors && Object.keys(errors).length && !computed) {
      // Continue to master resolution only when shape is otherwise usable.
      if (errors.projectId || errors.warehouseId || errors.items || Object.keys(errors).some((k) => k.startsWith('items['))) {
        return NextResponse.json({ error: 'Validation failed', fieldErrors: errors }, { status: 400 });
      }
    }
    if (!computed) return NextResponse.json({ error: 'Validation failed', fieldErrors: errors }, { status: 400 });

    // Classification: explicit values win; missing fields are inherited from
    // the linked GRN, then from its PO (same chain as the document).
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
    const dupErrors = Object.keys(masterErrors).length ? {} : await assertNoDuplicateDmrReceipt(user.companyId, computed);
    const allErrors = { ...masterErrors, ...dupErrors };
    if (Object.keys(allErrors).length) {
      return NextResponse.json({ error: 'Validation failed', fieldErrors: allErrors }, { status: 400 });
    }

    const h = computed.header;
    const submit = body.submit === true;
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';

    const result = await withTransaction(async (conn) => {
      const entryId = newId('dmr');
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'DMR', fiscalYear: fiscalYearFor(), prefix: 'DMR-',
      });
      const entrySource = h.grnId ? 'GRN_MRN_LINKED' : 'MANUAL';
      const status = submit ? 'SUBMITTED' : 'DRAFT';

      await conn.query(
        `INSERT INTO dmr_entries
           (id,companyId,docNo,projectId,projectName,warehouseId,warehouseName,storeEntryNo,entryDate,
            mrnNo,mrnDate,grnId,grnNo,poId,poNo,materialReceiptDate,gateEntryNo,supplierId,supplierName,
            billNo,billDate,challanNo,challanDate,vehicleNo,receivedBy,inspectedBy,department,remarks,
            subtotal,discountAmount,taxableAmount,taxAmount,freightAmount,totalAmount,entrySource,status,
            createdBy,createdByName,submittedBy,submittedAt)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,${submit ? "?, NOW()" : 'NULL, NULL'})`,
        [entryId, user.companyId, docNo, h.projectId, h.projectName ?? null, h.warehouseId, h.warehouseName ?? null,
         h.storeEntryNo, h.entryDate, h.mrnNo, h.mrnDate, h.grnId, h.grnNo ?? null, h.poId, h.poNo ?? null,
         h.materialReceiptDate, h.gateEntryNo, h.supplierId, h.supplierName, h.billNo, h.billDate, h.challanNo,
         h.challanDate, h.vehicleNo, h.receivedBy, h.inspectedBy, h.department, h.remarks,
         computed.subtotal, computed.discountAmount, computed.taxableAmount, computed.taxAmount,
         computed.freightAmount, computed.totalAmount, entrySource, status,
         user.id, user.name, ...(submit ? [user.id] : [])],
      );

      for (let i = 0; i < computed.items.length; i++) {
        const item = computed.items[i];
        await conn.query(
          `INSERT INTO dmr_entry_items
             (id,companyId,entryId,lineNo,productId,productCode,materialName,description,category,
              qty,uom,rate,discountPercent,discountAmount,taxableAmount,taxPercent,taxAmount,totalAmount,remarks)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [newId('dmri'), user.companyId, entryId, i + 1, item.productId, item.productCode, item.materialName,
           item.description, item.category, item.qty, item.uom, item.rate, item.discountPercent,
           item.discountAmount, item.taxableAmount, item.taxPercent, item.taxAmount, item.totalAmount, item.remarks],
        );
      }

      await applyInventoryClassificationColumns(conn, 'dmr_entries', entryId, user.companyId, { ...classification, projectId: h.projectId ?? classification.projectId });
      await writeDmrAudit(conn, {
        companyId: user.companyId, action: 'CREATE', entityId: entryId, userId: user.id, userName: user.name,
        details: `Manual DMR ${docNo} created (${status}) from ${entrySource}`, ip,
        changes: { status: { from: null, to: status }, totalAmount: { from: null, to: computed.totalAmount } },
      });

      return { id: entryId, docNo, status, entrySource };
    });

    return NextResponse.json(result, { status: 201 });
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

export const GET = tenantHandler(runGET);
export const POST = tenantHandler(runPOST);
