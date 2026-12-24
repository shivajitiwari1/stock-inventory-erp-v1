import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId, asDateString, asPositiveNumber, asNonNegativeNumber } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId } from '@/services/stockService';

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Supplier invoices (financial only - never changes stock). */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'po', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const conditions: string[] = ['i.companyId = ?'];
    const params: (string | number)[] = [user.companyId];
    const status = asString(sp.get('status'), 20);
    if (status) { conditions.push('i.status = ?'); params.push(status); }
    const search = asString(sp.get('search'), 100);
    if (search) {
      conditions.push('(i.docNo LIKE ? OR i.invoiceNo LIKE ? OR i.supplierName LIKE ?)');
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern);
    }
    const projectId = asId(sp.get('projectId'));
    if (projectId) { conditions.push('i.projectId = ?'); params.push(projectId); }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const [{ total }] = await d1Query<{ total: number }>(`SELECT COUNT(*) AS total FROM supplier_invoices i ${where}`, params);
    const statusRows = await d1Query<{ status: string; count: number }>(
      'SELECT status, COUNT(*) AS count FROM supplier_invoices WHERE companyId = ? GROUP BY status',
      [user.companyId]
    );
    const statusCounts = Object.fromEntries(statusRows.map((r) => [r.status, Number(r.count)]));
    let rows;
    try {
      rows = await d1Query(
        `SELECT i.*,
                (SELECT COUNT(*) FROM supplier_invoice_items x WHERE x.invoiceId = i.id) AS itemCount,
                (SELECT COUNT(*) FROM receipt_attachments a WHERE a.companyId = i.companyId AND a.invoiceId = i.id) AS attachmentCount
         FROM supplier_invoices i ${where} ORDER BY i.createdAt DESC LIMIT ? OFFSET ?`,
        [...params, pageSize, offset]
      );
    } catch {
      rows = await d1Query(
        `SELECT i.*, (SELECT COUNT(*) FROM supplier_invoice_items x WHERE x.invoiceId = i.id) AS itemCount, 0 AS attachmentCount
         FROM supplier_invoices i ${where} ORDER BY i.createdAt DESC LIMIT ? OFFSET ?`,
        [...params, pageSize, offset]
      );
    }
    return NextResponse.json({ rows, total, page, pageSize, statusCounts });
  } catch (err) {
    return handleApiError(err);
  }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'po', 'add');

    const body = await request.json();
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];
    if (!rawItems.length || rawItems.length > 100) {
      return NextResponse.json({ error: 'Provide 1-100 line items' }, { status: 400 });
    }

    const result = await withTransaction(async (conn) => {
      let supplierName = asString(body.supplierName, 255);
      let supplierId = asId(body.supplierId);
      if (supplierId) {
        const [supRows] = await conn.query<RowDataPacket[]>('SELECT id, name FROM suppliers WHERE id = ? AND companyId = ?', [supplierId, user.companyId]);
        if (!supRows[0]) throw Object.assign(new Error('Unknown supplier'), { status: 400 });
        supplierName = supRows[0].name;
      }

      // Resolve the PO and project through the linked GRN so the invoice always
      // references the correct approved PO (never an unrelated one).
      let poId = asId(body.poId);
      let projectId = asId(body.projectId);
      const grnId = asId(body.grnId);
      let grnSupplierId: string | null = null;
      let grnSupplierName: string | null = null;
      if (grnId) {
        const [grnRows] = await conn.query<RowDataPacket[]>('SELECT id, poId, supplierId, supplierName, projectId FROM grn_receipts WHERE id = ? AND companyId = ?', [grnId, user.companyId]);
        if (!grnRows[0]) throw Object.assign(new Error('Unknown GRN'), { status: 400 });
        grnSupplierId = grnRows[0].supplierId ? String(grnRows[0].supplierId) : null;
        grnSupplierName = grnRows[0].supplierName ? String(grnRows[0].supplierName) : null;
        if (supplierId && grnSupplierId && String(grnSupplierId) !== supplierId) {
          throw Object.assign(new Error('The GRN belongs to a different supplier'), { status: 400 });
        }
        // Auto-derive supplier from GRN when not explicitly provided.
        if (!supplierId && grnSupplierId) {
          supplierId = grnSupplierId;
          supplierName = grnSupplierName;
        }
        if (poId && String(grnRows[0].poId ?? '') !== poId) {
          throw Object.assign(new Error('The invoice PO does not match the linked GRN purchase order'), { status: 400 });
        }
        if (projectId && grnRows[0].projectId && projectId !== String(grnRows[0].projectId)) {
          throw Object.assign(new Error('The invoice project does not match the GRN project'), { status: 400 });
        }
        if (!poId && grnRows[0].poId) poId = String(grnRows[0].poId);
        if (!projectId && grnRows[0].projectId) projectId = String(grnRows[0].projectId);
      }
      // If GRN has a supplier and invoice didn't specify one, it's now derived.
      // If GRN has no supplier and invoice didn't specify one, supplierId remains null (non-PO invoice).
      if (poId) {
        const [poRows] = await conn.query<RowDataPacket[]>('SELECT id, supplierId, supplierName, projectId FROM purchase_orders WHERE id = ? AND companyId = ?', [poId, user.companyId]);
        const po = poRows[0];
        if (!po) throw Object.assign(new Error('Unknown purchase order'), { status: 400 });
        if (supplierId && po.supplierId && supplierId !== String(po.supplierId)) throw Object.assign(new Error('The invoice supplier does not match the purchase order supplier'), { status: 400 });
        if (projectId && po.projectId && projectId !== String(po.projectId)) throw Object.assign(new Error('The invoice project does not match the purchase order project'), { status: 400 });
        if (!supplierId && po.supplierId) { supplierId = String(po.supplierId); supplierName = String(po.supplierName ?? ''); }
        if (!projectId && po.projectId) projectId = String(po.projectId);
      }
      if (projectId) {
        const [projRows] = await conn.query<RowDataPacket[]>('SELECT id FROM projects WHERE id = ? AND companyId = ?', [projectId, user.companyId]);
        if (!projRows[0]) throw Object.assign(new Error('Unknown project'), { status: 400 });
      }

      // Duplicate supplier invoice number (same company, not rejected).
      const invoiceNo = asString(body.invoiceNo, 100);
      if (invoiceNo) {
        const [dup] = await conn.query<RowDataPacket[]>(
          `SELECT docNo FROM supplier_invoices WHERE companyId = ? AND invoiceNo = ? AND status <> 'REJECTED' LIMIT 1`,
          [user.companyId, invoiceNo]
        );
        if (dup[0]) throw Object.assign(new Error(`Invoice number ${invoiceNo} is already used by ${dup[0].docNo}`), { status: 409 });
      }

      interface Line { productId: string; productName: string; unit: string; quantity: number; rate: number; taxPercent: number | null; amount: number }
      const lines: Line[] = [];
      let subtotal = 0;
      let taxAmount = 0;
      for (const raw of rawItems) {
        const r = raw as Record<string, unknown>;
        const productId = asId(r.productId);
        const quantity = asPositiveNumber(r.quantity);
        const rate = asNonNegativeNumber(r.rate);
        if (!productId || !quantity || rate === null) {
          throw Object.assign(new Error('Each item needs productId, positive quantity and rate'), { status: 400 });
        }
        const [prodRows] = await conn.query<RowDataPacket[]>('SELECT id, name, unitType FROM products WHERE id = ? AND companyId = ?', [productId, user.companyId]);
        if (!prodRows[0]) throw Object.assign(new Error(`Unknown product: ${productId}`), { status: 400 });
        const taxPercent = r.taxPercent === undefined ? null : asNonNegativeNumber(r.taxPercent);
        const amount = round2(quantity * rate);
        subtotal = round2(subtotal + amount);
        if (taxPercent) taxAmount = round2(taxAmount + round2(amount * taxPercent / 100));
        lines.push({ productId, productName: prodRows[0].name, unit: prodRows[0].unitType ?? 'PCS', quantity, rate, taxPercent, amount });
      }
      const totalAmount = round2(subtotal + taxAmount);

      const invoiceId = newId('sinv');
      const invoiceDate = asDateString(body.invoiceDate);
      const dueDate = asDateString(body.dueDate);
      if (invoiceDate && dueDate && String(dueDate) < String(invoiceDate)) {
        throw Object.assign(new Error('Payment due date cannot be before the invoice date'), { status: 400 });
      }
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'SI', fiscalYear: fiscalYearFor(), prefix: 'SI-',
      });

      await conn.query(
        `INSERT INTO supplier_invoices
           (id, companyId, docNo, supplierId, supplierName, invoiceNo, invoiceDate, dueDate, poId, grnId, projectId,
            subtotal, taxAmount, totalAmount, status, remarks, createdBy, createdByName)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?)`,
        [invoiceId, user.companyId, docNo, supplierId, supplierName, invoiceNo,
         invoiceDate, dueDate, poId, grnId, projectId,
         subtotal, taxAmount, totalAmount, asString(body.remarks, 500), user.id, user.name]
      );

      for (const line of lines) {
        await conn.query(
          `INSERT INTO supplier_invoice_items (id, invoiceId, productId, productName, unit, quantity, rate, taxPercent, amount)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [newId('sinvi'), invoiceId, line.productId, line.productName, line.unit,
           line.quantity, line.rate, line.taxPercent, line.amount]
        );
      }

      return { id: invoiceId, docNo, subtotal, taxAmount, totalAmount };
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
