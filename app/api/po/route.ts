import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId, asDateString, asPositiveNumber, asNonNegativeNumber } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId } from '@/services/stockService';
import { validateClassification, inheritClassification } from '@/lib/classification';
import { paymentTermSnapshot } from '@/lib/paymentTerms';

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'po', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const conditions: string[] = ['p.companyId = ?'];
    const params: (string | number)[] = [user.companyId];

    const status = asString(sp.get('status'), 20);
    if (status) { conditions.push('p.status = ?'); params.push(status); }
    const search = asString(sp.get('search'), 100);
    if (search) {
      conditions.push('(p.docNo LIKE ? OR p.supplierName LIKE ? OR p.projectSite LIKE ? OR pr.name LIKE ? OR w.name LIKE ?)');
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern, pattern, pattern);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const joins = 'LEFT JOIN projects pr ON pr.id = p.projectId AND pr.companyId = p.companyId LEFT JOIN warehouses w ON w.id = p.warehouseId AND w.companyId = p.companyId';
    const [[{ total }], rows] = await Promise.all([
      d1Query<{ total: number }>(`SELECT COUNT(*) AS total FROM purchase_orders p ${joins} ${where}`, params),
      d1Query(
      `SELECT p.*, COALESCE(pr.name,p.projectSite) AS projectName, w.name AS warehouseName, (SELECT COUNT(*) FROM purchase_order_items i WHERE i.poId = p.id) AS itemCount,
              (SELECT COALESCE(SUM(i.orderedQty),0) FROM purchase_order_items i WHERE i.poId = p.id) AS orderedTotal,
              (SELECT COALESCE(SUM(i.receivedQty),0) FROM purchase_order_items i WHERE i.poId = p.id) AS receivedTotal
       FROM purchase_orders p ${joins} ${where} ORDER BY p.createdAt DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    ),
    ]);
    return NextResponse.json({ rows, total, page, pageSize });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Create a draft purchase order with line items. */
async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'po', 'add');

    const body = await request.json();
    const supplierId = asId(body.supplierId);
    const quotationId = asId(body.quotationId);
    const requestedProjectId = asId(body.projectId);
    const requestedWarehouseId = asId(body.warehouseId);
    if (!supplierId && !quotationId) return NextResponse.json({ error: 'supplierId is required (or provide quotationId)' }, { status: 400 });
    if (!requestedWarehouseId) return NextResponse.json({ error: 'Warehouse is required' }, { status: 400 });
    if (!requestedProjectId && !quotationId && !asId(body.rfqId)) {
      return NextResponse.json({ error: 'Project is required' }, { status: 400 });
    }
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];
    if ((!rawItems.length || rawItems.length > 100) && !quotationId) {
      return NextResponse.json({ error: 'Provide 1-100 line items (or select a quotation to prefill)' }, { status: 400 });
    }

    type PoItem = { productId: string; orderedQty: number; rate: number; taxPercent: number; hsn: string | null; quotationItemId: string | null };
    const items: PoItem[] = [];
    for (const raw of rawItems) {
      const r = raw as Record<string, unknown>;
      const productId = asId(r.productId);
      const orderedQty = asPositiveNumber(r.orderedQty);
      const rate = asNonNegativeNumber(r.rate);
      const taxPercent = asNonNegativeNumber(r.taxPercent) ?? 0;
      if (!productId || !orderedQty || rate === null) {
        return NextResponse.json({ error: 'Each item needs productId, positive orderedQty and non-negative rate' }, { status: 400 });
      }
      items.push({ productId, orderedQty, rate, taxPercent, hsn: asString(r.hsn, 20), quotationItemId: asId(r.quotationItemId) });
    }

    const result = await withTransaction(async (conn) => {
      let resolvedSupplierId = supplierId;
      let resolvedSupplierName: string | null = null;
      let resolvedRfqId: string | null = asId(body.rfqId);
      let resolvedItems = items;
      let quotation: Record<string, unknown> | null = null;
      if (quotationId) {
        const [qRows] = await conn.query<RowDataPacket[]>(
          `SELECT * FROM supplier_quotations WHERE id = ? AND companyId = ? FOR UPDATE`,
          [quotationId, user.companyId]
        );
        const q = qRows[0];
        if (!q) throw Object.assign(new Error('Unknown quotation'), { status: 400 });
        quotation = q as Record<string, unknown>;
        if (!['SELECTED', 'SUBMITTED', 'APPROVED'].includes(String(q.status))) {
          throw Object.assign(new Error(`Quotation is not selectable (status ${q.status})`), { status: 409 });
        }
        if (q.supplierId) resolvedSupplierId = String(q.supplierId);
        resolvedSupplierName = q.supplierName ? String(q.supplierName) : null;
        resolvedRfqId = q.rfqId ? String(q.rfqId) : null;

        const [qItems] = await conn.query<RowDataPacket[]>(
          `SELECT qi.id, qi.productId, qi.quantity, qi.rate, qi.taxPercent FROM quotation_items qi JOIN supplier_quotations q ON q.id = qi.quotationId WHERE q.id = ? AND q.companyId = ? ORDER BY qi.id`,
          [quotationId, user.companyId]
        );
        if (!qItems.length) throw Object.assign(new Error('Selected quotation has no lines'), { status: 400 });

        // Remaining quotable quantity per quotation line: quoted qty minus qty already ordered on non-cancelled POs.
        const [usedRows] = await conn.query<RowDataPacket[]>(
          `SELECT poi.quotationItemId AS quotationItemId, COALESCE(SUM(poi.orderedQty), 0) AS used
           FROM purchase_order_items poi JOIN purchase_orders po ON po.id = poi.poId
           WHERE po.companyId = ? AND po.status NOT IN ('CANCELLED', 'REJECTED')
             AND poi.quotationItemId IS NOT NULL
             AND poi.quotationItemId IN (SELECT qi.id FROM quotation_items qi JOIN supplier_quotations q ON q.id = qi.quotationId WHERE q.id = ? AND q.companyId = ?)
           GROUP BY poi.quotationItemId`,
          [user.companyId, quotationId, user.companyId]
        );
        const used = new Map(usedRows.map((r) => [String(r.quotationItemId), Number(r.used)]));
        const remaining = new Map(qItems.map((qi) => [String(qi.id), Number(qi.quantity) - (used.get(String(qi.id)) ?? 0)]));

        if (items.length === 0) {
          resolvedItems = qItems
            .filter((qi) => (remaining.get(String(qi.id)) ?? 0) > 1e-9)
            .map((qi) => ({
              productId: String(qi.productId),
              orderedQty: remaining.get(String(qi.id)) as number,
              rate: Number(qi.rate),
              taxPercent: qi.taxPercent == null ? 0 : Number(qi.taxPercent),
              hsn: null,
              quotationItemId: String(qi.id),
            }));
          if (!resolvedItems.length) {
            throw Object.assign(new Error('Selected quotation is fully converted to purchase orders'), { status: 409 });
          }
        } else {
          resolvedItems = items.map((it) => {
            const qi = it.quotationItemId
              ? qItems.find((x) => String(x.id) === it.quotationItemId)
              : qItems.find((x) => String(x.productId) === it.productId);
            if (!qi) throw Object.assign(new Error(`Quotation has no line for product ${it.productId}`), { status: 400 });
            if (String(qi.productId) !== it.productId) {
              throw Object.assign(new Error('Quotation line product mismatch'), { status: 400 });
            }
            const left = remaining.get(String(qi.id)) ?? 0;
            if (it.orderedQty > left + 1e-9) {
              throw Object.assign(new Error(`Ordered qty exceeds quotation remaining qty (${left}) for product ${it.productId}`), { status: 409 });
            }
            remaining.set(String(qi.id), left - it.orderedQty);
            return { ...it, quotationItemId: String(qi.id) };
          });
        }
      }
      const [supplier] = await conn.query<RowDataPacket[]>('SELECT id, name FROM suppliers WHERE id = ? AND companyId = ?', [resolvedSupplierId, user.companyId]);
      if (!supplier[0]) throw Object.assign(new Error('Unknown supplier'), { status: 400 });

      const q = async (sql: string, params: unknown[]) => {
        const [rows] = await conn.query<RowDataPacket[]>(sql, params);
        return rows as Record<string, unknown>[];
      };
      // Inherit classification from the source RFQ / quotation (explicit PO values win),
      // while preserving the source RFQ project.
      const rfqParent = resolvedRfqId
        ? (await q('SELECT projectId, departmentId, workLocationId, costCentreId FROM rfqs WHERE id = ? AND companyId = ?', [resolvedRfqId, user.companyId]))[0]
        : null;
      if (resolvedRfqId && !rfqParent) throw Object.assign(new Error('Unknown RFQ for this company'), { status: 400 });
      if (rfqParent?.projectId && requestedProjectId && String(rfqParent.projectId) !== requestedProjectId) {
        throw Object.assign(new Error('PO project must match the source RFQ project'), { status: 400 });
      }
      const quotationParent = quotation
        ? {
            projectId: quotation.projectId ? String(quotation.projectId) : null,
            departmentId: quotation.departmentId ? String(quotation.departmentId) : null,
            workLocationId: quotation.workLocationId ? String(quotation.workLocationId) : null,
            costCentreId: quotation.costCentreId ? String(quotation.costCentreId) : null,
          }
        : null;
      const parent = inheritClassification(rfqParent, ['projectId', 'departmentId', 'workLocationId', 'costCentreId'], quotationParent ?? {});
      const classification = await validateClassification(q, user.companyId, inheritClassification(parent, ['projectId', 'departmentId', 'workLocationId', 'costCentreId'], {
        projectId: requestedProjectId, departmentId: body.departmentId, workLocationId: body.workLocationId, costCentreId: body.costCentreId,
        warehouseId: requestedWarehouseId,
      }), { requireProjectWarehouse: true });
      const nameOf = async (table: string, id: string | null | undefined) =>
        id ? String((await q(`SELECT name FROM ${table} WHERE id = ? AND companyId = ?`, [id, user.companyId]))[0]?.name ?? '') : '';
      const projectName = await nameOf('projects', classification.projectId ?? undefined);
      const departmentName = await nameOf('departments', classification.departmentId ?? undefined);

      // Tax profile: explicit PO value, else the quotation's slab.
      const taxProfileId = body.taxProfileId
        ? String(body.taxProfileId)
        : quotation?.taxProfileId ? String(quotation.taxProfileId) : null;
      // Tax profile snapshot (configuration, never an assumption).
      let taxSnapshot: string | null = null;
      if (taxProfileId) {
        const [rate] = await q('SELECT * FROM tax_rates WHERE id = ? AND companyId = ?', [taxProfileId, user.companyId]);
        if (!rate) throw Object.assign(new Error('Unknown tax profile for this company'), { status: 400 });
        taxSnapshot = JSON.stringify({ taxRateId: rate.id, code: rate.code, name: rate.name, ratePercent: rate.ratePercent, cgstPercent: rate.cgstPercent, sgstPercent: rate.sgstPercent, igstPercent: rate.igstPercent, taxCategory: rate.taxCategory, effectiveFrom: rate.effectiveFrom, effectiveTo: rate.effectiveTo, capturedAt: new Date().toISOString() });
      }
      // Payment terms: explicit PO value, else the quotation's terms.
      const paymentTermsInput = body.paymentTermsId ?? quotation?.paymentTermsId ?? null;
      let paymentTermsId: string | null = null;
      let termSnapshot: string | null = null;
      let paymentTermsText = asString(body.paymentTerms, 255);
      if (paymentTermsInput) {
        const [term] = await q('SELECT * FROM payment_terms WHERE id = ? AND companyId = ?', [String(paymentTermsInput), user.companyId]);
        if (!term) throw Object.assign(new Error('Unknown payment term for this company'), { status: 400 });
        paymentTermsId = String(term.id);
        paymentTermsText = paymentTermsText || String(term.name ?? '');
        const basis = asDateString(body.orderDate) ?? new Date().toISOString().slice(0, 10);
        termSnapshot = JSON.stringify(paymentTermSnapshot(term as never, basis));
      }

      const poId = newId('po');
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'PO', fiscalYear: fiscalYearFor(), prefix: 'PO-',
      });

      await conn.query(
        `INSERT INTO purchase_orders
           (id, companyId, docNo, supplierId, supplierName, rfqId, quotationId, warehouseId, projectSite, department,
            orderDate, expectedDate, paymentTerms, deliveryTerms, status, createdBy, remarks,
            projectId, departmentId, workLocationId, costCentreId, taxProfileId, paymentTermsId, taxSnapshot, paymentTermSnapshot)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [poId, user.companyId, docNo, resolvedSupplierId, resolvedSupplierName || supplier[0].name, resolvedRfqId, quotationId,
         classification.warehouseId, projectName || asString(body.projectSite, 100), departmentName || asString(body.department, 100),
         asDateString(body.orderDate), asDateString(body.expectedDate),
         paymentTermsText, asString(body.deliveryTerms, 255),
         user.id, asString(body.remarks, 1000),
         classification.projectId ?? null, classification.departmentId ?? null, classification.workLocationId ?? null, classification.costCentreId ?? null,
         taxProfileId, paymentTermsId, taxSnapshot, termSnapshot]
      );

      for (const item of resolvedItems) {
        const [productRows] = await conn.query<RowDataPacket[]>('SELECT id, name, unitType FROM products WHERE id = ? AND companyId = ?', [item.productId, user.companyId]);
        if (!productRows[0]) throw Object.assign(new Error(`Unknown product: ${item.productId}`), { status: 400 });
        await conn.query(
          `INSERT INTO purchase_order_items (id, poId, productId, productName, hsn, unit, orderedQty, rate, taxPercent, quotationItemId)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [newId('poi'), poId, item.productId, productRows[0].name, item.hsn,
           productRows[0].unitType ?? 'PCS', item.orderedQty, item.rate, item.taxPercent, item.quotationItemId]
        );
      }

      return { id: poId, docNo };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
