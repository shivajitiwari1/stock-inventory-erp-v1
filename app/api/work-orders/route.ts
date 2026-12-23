import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run, withTransaction } from '@/lib/d1';
import { getAuthUser, handleApiError } from '@/lib/rbac';
import { writeAuditLog, getAuditUser, getClientIp } from '@/lib/auditLog';
import { lineAmount } from '@/lib/workOrders';

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const rows = await d1Query<Record<string, unknown>>(
      `SELECT w.*, p.name AS projectName, c.name AS contractorLabel
         FROM work_orders w
         LEFT JOIN projects p ON p.id = w.projectId
         LEFT JOIN contractors c ON c.id = w.contractorId
        WHERE w.companyId = ?
        ORDER BY w.woDate DESC, w.createdAt DESC`,
      [user.companyId]
    );
    const ids = rows.map((r) => String(r.id));
    let billedByWo: Record<string, number> = {};
    if (ids.length) {
      const bills = await d1Query<{ woId: string; total: number }>(
        `SELECT woId, COALESCE(SUM(netPayable), 0) AS total FROM contractor_bills WHERE companyId = ? AND status IN ('SUBMITTED', 'APPROVED') GROUP BY woId`,
        [user.companyId]
      );
      billedByWo = Object.fromEntries(bills.map((b) => [String(b.woId), Number(b.total)]));
    }
    return NextResponse.json(rows.map((r) => ({ ...r, billedAmount: billedByWo[String(r.id)] ?? 0 })));
  } catch (error) {
    return handleApiError(error);
  }
}

interface ItemInput { description?: unknown; hsnSac?: unknown; uom?: unknown; quantity?: unknown; rate?: unknown }

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    const woNo = String(body.woNo ?? '').trim();
    const contractorId = String(body.contractorId ?? '');
    const woDate = String(body.woDate ?? '').slice(0, 10);
    const items: ItemInput[] = Array.isArray(body.items) ? body.items : [];
    if (!woNo) return NextResponse.json({ error: 'Work order number is required' }, { status: 400 });
    if (!contractorId) return NextResponse.json({ error: 'Contractor is required' }, { status: 400 });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(woDate)) return NextResponse.json({ error: 'Work order date is required' }, { status: 400 });
    if (!items.length) return NextResponse.json({ error: 'At least one BOQ item is required' }, { status: 400 });

    const contractor = await d1Query<{ id: string; name: string }>('SELECT id, name FROM contractors WHERE id = ? AND companyId = ?', [contractorId, user.companyId]);
    if (!contractor.length) return NextResponse.json({ error: 'Unknown contractor for this company' }, { status: 400 });
    for (const [field, table] of [['projectId', 'projects'], ['departmentId', 'departments'], ['workLocationId', 'work_locations'], ['costCentreId', 'cost_centres'], ['taxProfileId', 'tax_rates'], ['paymentTermsId', 'payment_terms']] as const) {
      const value = body[field];
      if (!value) continue;
      const found = await d1Query(`SELECT id FROM ${table} WHERE id = ? AND companyId = ?`, [String(value), user.companyId]);
      if (!found.length) return NextResponse.json({ error: `Unknown ${field} for this company` }, { status: 400 });
    }

    const prepared = items.map((it, i) => {
      const description = String(it.description ?? '').trim();
      if (!description) throw Object.assign(new Error(`Item ${i + 1}: description is required`), { status: 400 });
      const quantity = String(it.quantity ?? '0');
      const rate = String(it.rate ?? '0');
      return { lineNo: i + 1, description, hsnSac: it.hsnSac ? String(it.hsnSac) : null, uom: it.uom ? String(it.uom) : null, quantity, rate, amount: lineAmount(quantity, rate) };
    });
    const boqTotal = prepared.reduce((sum, it) => sum + Number(it.amount), 0).toFixed(4);

    const id = `wo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const now = new Date().toISOString();
    await withTransaction(async (conn) => {
      await conn.query(
        `INSERT INTO work_orders (id, companyId, woNo, woDate, contractorId, contractorName, projectId, departmentId, workLocationId, costCentreId,
                                  description, validFrom, validTo, taxProfileId, paymentTermsId, retentionPercent, advancePercent, boqTotal,
                                  status, createdBy, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?)`,
        [id, user.companyId, woNo, woDate, contractorId, contractor[0].name,
         body.projectId ?? null, body.departmentId ?? null, body.workLocationId ?? null, body.costCentreId ?? null,
         body.description ?? null, body.validFrom ?? null, body.validTo ?? null, body.taxProfileId ?? null, body.paymentTermsId ?? null,
         Number(body.retentionPercent ?? 0), Number(body.advancePercent ?? 0), boqTotal, user.id, now, now]
      );
      for (const it of prepared) {
        await conn.query(
          `INSERT INTO work_order_items (id, companyId, woId, lineNo, description, hsnSac, uom, quantity, rate, amount)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [`woi_${id}_${it.lineNo}`, user.companyId, id, it.lineNo, it.description, it.hsnSac, it.uom, it.quantity, it.rate, it.amount]
        );
      }
    });

    const { userId, userName } = await getAuditUser(request);
    await writeAuditLog({ action: 'CREATE', entityType: 'work_order', entityId: id, details: woNo, userId, userName, ipAddress: getClientIp(request) });
    const [row] = await d1Query('SELECT * FROM work_orders WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json(row, { status: 201 });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    const code = (error as { code?: string })?.code;
    if (code === '23505' || code === 'ER_DUP_ENTRY') return NextResponse.json({ error: 'Work order number already exists' }, { status: 409 });
    return handleApiError(error);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
