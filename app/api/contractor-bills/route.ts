import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, withTransaction } from '@/lib/d1';
import { RowDataPacket } from '@/lib/sql-types';
import { getAuthUser, handleApiError } from '@/lib/rbac';
import { writeAuditLog, getAuditUser, getClientIp } from '@/lib/auditLog';
import { computeBill, quantityByItem } from '@/lib/workOrders';
import { checkMeasurementLimit } from '@/lib/workOrderMeasurementLimit';
import { validateClassification, inheritClassification } from '@/lib/classification';
import { resolveTaxRate, taxContext, gstTotals, serializeTaxSnapshot, resolvePaymentTerm } from '@/lib/finance';

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const rows = await d1Query<Record<string, unknown>>(
      `SELECT b.*, w.woNo AS woNo, p.name AS projectName, d.name AS departmentName
         FROM contractor_bills b
         LEFT JOIN work_orders w ON w.id = b.woId AND w.companyId = b.companyId
         LEFT JOIN projects p ON p.id = b.projectId AND p.companyId = b.companyId
         LEFT JOIN departments d ON d.id = b.departmentId AND d.companyId = b.companyId
        WHERE b.companyId = ?
        ORDER BY b.billDate DESC, b.createdAt DESC`,
      [user.companyId]
    );
    return NextResponse.json(rows);
  } catch (error) {
    return handleApiError(error);
  }
}

/** Generates an RA bill from verified, unbilled measurements of one work order. */
async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    const woId = String(body.woId ?? '');
    const billDate = String(body.billDate ?? new Date().toISOString()).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(billDate)) return NextResponse.json({ error: 'Valid bill date is required' }, { status: 400 });

    const billId = `cb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const billNo = String(body.billNo ?? `RA-${Date.now().toString().slice(-8)}`);

    const result = await withTransaction(async (conn) => {
      const q = async (sql: string, params: unknown[]) => {
        const [rows] = await conn.query<RowDataPacket[]>(sql, params);
        return rows as Record<string, unknown>[];
      };
      const [woRows] = await conn.query<RowDataPacket[]>('SELECT * FROM work_orders WHERE id = ? AND companyId = ? FOR UPDATE', [woId, user.companyId]);
      const wo = woRows[0];
      if (!wo) throw Object.assign(new Error('Work order not found'), { status: 404 });
      if (!['APPROVED', 'IN_PROGRESS'].includes(String(wo.status))) throw Object.assign(new Error('Work order must be approved or in progress'), { status: 409 });
      await checkMeasurementLimit(conn, user.companyId, woId);

      // Classification, GST slab and payment terms are inherited from the Work
      // Order unless the bill sets them explicitly.
      const classification = await validateClassification(q, user.companyId, inheritClassification(wo as Record<string, unknown>, ['projectId', 'departmentId', 'workLocationId', 'costCentreId'], {
        projectId: body.projectId, departmentId: body.departmentId, workLocationId: body.workLocationId, costCentreId: body.costCentreId,
      }));

      const taxProfileId = body.taxProfileId ?? wo.taxProfileId ?? null;
      const paymentTermsInput = body.paymentTermsId ?? wo.paymentTermsId ?? null;

      const [measurements] = await conn.query<RowDataPacket[]>(
        `SELECT id, woItemId, measuredQuantity FROM work_order_measurements
          WHERE woId = ? AND companyId = ? AND status = 'VERIFIED' AND billId IS NULL FOR UPDATE`,
        [woId, user.companyId]
      );
      if (!measurements.length) throw Object.assign(new Error('No verified unbilled measurements for this work order'), { status: 409 });

      const [items] = await conn.query<RowDataPacket[]>('SELECT id, description, rate FROM work_order_items WHERE woId = ? AND companyId = ?', [woId, user.companyId]);
      const itemById = new Map(items.map((i) => [String(i.id), i]));
      const quantities = quantityByItem(measurements, (m) => m.measuredQuantity as string);

      const billLines = Object.entries(quantities).map(([woItemId, quantity]) => {
        const item = itemById.get(woItemId);
        if (!item) throw Object.assign(new Error('Measurement references an unknown BOQ item'), { status: 400 });
        return { woItemId, description: String(item.description ?? ''), quantity, rate: String(item.rate ?? '0') };
      });
      // First pass without tax gives the certified gross, which is the GST base.
      const baseBill = computeBill({
        items: billLines,
        retentionPercent: body.retentionPercent ?? wo.retentionPercent ?? 0,
        advanceRecovery: body.advanceRecovery ?? 0,
        taxAmount: 0,
        deductions: body.deductions ?? 0,
      });

      // GST slab on the certified value (place of supply from contractor vs company).
      let rate = null as Awaited<ReturnType<typeof resolveTaxRate>> | null;
      let context = null as Awaited<ReturnType<typeof taxContext>> | null;
      if (taxProfileId) {
        rate = await resolveTaxRate(q, user.companyId, String(taxProfileId), billDate);
        const [contractor] = wo.contractorId
          ? await q('SELECT gstNo, state FROM contractors WHERE id = ? AND companyId = ?', [String(wo.contractorId), user.companyId])
          : [];
        context = await taxContext(q, user.companyId, { gstin: contractor?.gstNo ? String(contractor.gstNo) : null, state: contractor?.state ? String(contractor.state) : null });
      }
      const totals = rate && context ? gstTotals([{ taxable: baseBill.grossAmount }], rate, context) : null;
      const taxAmount = totals ? Number(totals.totalTax) : Number(body.taxAmount ?? 0);

      const bill = computeBill({
        items: billLines,
        retentionPercent: body.retentionPercent ?? wo.retentionPercent ?? 0,
        advanceRecovery: body.advanceRecovery ?? 0,
        taxAmount,
        deductions: body.deductions ?? 0,
      });

      // Payment terms -> due date + snapshot.
      let paymentTermsId: string | null = null;
      let paymentTermSnapshotJson: string | null = null;
      let dueDate: string | null = null;
      if (paymentTermsInput) {
        const term = await resolvePaymentTerm(q, user.companyId, String(paymentTermsInput), {
          invoiceDate: billDate, billReceiptDate: billDate, workCertificationDate: billDate,
        });
        paymentTermsId = term.paymentTermsId;
        paymentTermSnapshotJson = term.snapshot;
        dueDate = term.dueDate;
      }

      const now = new Date().toISOString();
      await conn.query(
        `INSERT INTO contractor_bills (id, companyId, billNo, billDate, woId, contractorId, contractorName, projectId, periodFrom, periodTo,
                                       grossAmount, retentionAmount, advanceRecovery, taxAmount, deductions, netPayable, status, createdBy, createdAt, updatedAt,
                                       departmentId, workLocationId, costCentreId, taxProfileId, paymentTermsId, taxSnapshot, paymentTermSnapshot, supplyType,
                                       cgstAmount, sgstAmount, utgstAmount, igstAmount, dueDate)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED', ?, ?, ?,
                 ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [billId, user.companyId, billNo, billDate, woId, wo.contractorId ?? null, String(wo.contractorName ?? ''),
         classification.projectId ?? wo.projectId ?? null, body.periodFrom ?? null, body.periodTo ?? null,
         bill.grossAmount, bill.retentionAmount, bill.advanceRecovery, bill.taxAmount, bill.deductions, bill.netPayable, user.id, now, now,
         classification.departmentId ?? null, classification.workLocationId ?? null, classification.costCentreId ?? null,
         taxProfileId ? String(taxProfileId) : null, paymentTermsId,
         totals && rate && context ? serializeTaxSnapshot(rate, totals, context) : null, paymentTermSnapshotJson, totals?.supplyType ?? null,
         totals?.cgstAmount ?? 0, totals?.sgstAmount ?? 0, totals?.utgstAmount ?? 0, totals?.igstAmount ?? 0, dueDate]
      );
      for (const line of bill.items) {
        await conn.query(
          `INSERT INTO contractor_bill_items (id, companyId, billId, woItemId, description, quantity, rate, amount) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [`cbi_${billId}_${line.woItemId}`, user.companyId, billId, line.woItemId, line.description ?? null, line.quantity, line.rate, line.amount]
        );
      }
      for (const m of measurements) {
        await conn.query('UPDATE work_order_measurements SET billId = ? WHERE id = ?', [billId, String(m.id)]);
      }
      return bill;
    });

    const { userId, userName } = await getAuditUser(request);
    await writeAuditLog({ action: 'CREATE', entityType: 'contractor_bill', entityId: billId, details: `${billNo} ${result.netPayable}`, userId, userName, ipAddress: getClientIp(request) });
    const [row] = await d1Query('SELECT * FROM contractor_bills WHERE id = ? AND companyId = ?', [billId, user.companyId]);
    return NextResponse.json(row, { status: 201 });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    const code = (error as { code?: string })?.code;
    if (code === '23505' || code === 'ER_DUP_ENTRY') return NextResponse.json({ error: 'Bill number already exists' }, { status: 409 });
    return handleApiError(error);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
