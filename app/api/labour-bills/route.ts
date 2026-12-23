import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId, asDateString, asNonNegativeNumber, asPositiveNumber } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId } from '@/services/stockService';
import { roundMoney } from '@/lib/money';
import { dueDateFor, paymentTermSnapshot } from '@/lib/paymentTerms';
import { gstSplit, supplyTypeFor } from '@/lib/gst';

const r2 = (n: number) => Number(roundMoney(n));

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'contractors', 'view');
    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const conditions = ['b.companyId = ?'];
    const params: (string|number)[] = [user.companyId];
    const status = asString(sp.get('status'), 30); if (status) { conditions.push('b.status = ?'); params.push(status); }
    const projectId = asId(sp.get('projectId')); if (projectId) { conditions.push('b.projectId = ?'); params.push(projectId); }
    const contractorId = asId(sp.get('contractorId')); if (contractorId) { conditions.push('b.contractorId = ?'); params.push(contractorId); }
    const search = asString(sp.get('search'), 100);
    if (search) { conditions.push('(b.docNo LIKE ? OR b.contractorName LIKE ?)'); params.push(`%${search}%`, `%${search}%`); }
    const where = `WHERE ${conditions.join(' AND ')}`;
    const [{ total }] = await d1Query<{total:number}>(`SELECT COUNT(*) AS total FROM labour_bills b ${where}`, params);
    const rows = await d1Query(
      `SELECT b.*, (SELECT COUNT(*) FROM labour_bill_items i WHERE i.labourBillId=b.id) AS itemCount,
              p.name AS projectName
         FROM labour_bills b LEFT JOIN projects p ON p.id=b.projectId
        ${where} ORDER BY b.billDate DESC, b.createdAt DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );
    return NextResponse.json({ rows, total, page, pageSize });
  } catch (err) { return handleApiError(err); }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'contractors', 'add');
    const body = await request.json();
    const billDate = asDateString(body.billDate) ?? new Date().toISOString().slice(0,10);
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];
    if (!rawItems.length || rawItems.length > 200) return NextResponse.json({ error: 'Provide 1-200 line items' }, { status: 400 });

    const result = await withTransaction(async (conn) => {
      const contractorId = asId(body.contractorId);
      let contractorName = asString(body.contractorName, 255);
      if (contractorId) {
        const [cRows] = await conn.query<RowDataPacket[]>('SELECT id, name, gstin, state FROM contractors WHERE id = ? AND companyId = ?', [contractorId, user.companyId]);
        if (!cRows[0]) throw Object.assign(new Error('Unknown contractor'), { status: 400 });
        contractorName = contractorName || String(cRows[0].name ?? '');
      }
      const projectId = asId(body.projectId); const departmentId = asId(body.departmentId);
      const workLocationId = asId(body.workLocationId); const costCentreId = asId(body.costCentreId);
      for (const [label, val, table] of [['project', projectId, 'projects'], ['department', departmentId, 'departments'], ['work location', workLocationId, 'work_locations'], ['cost centre', costCentreId, 'cost_centres']] as const) {
        if (val) { const [r] = await conn.query<RowDataPacket[]>(`SELECT id FROM ${table} WHERE id=? AND companyId=?`, [val, user.companyId]); if (!r[0]) throw Object.assign(new Error(`Unknown ${label}`), { status: 400 }); }
      }

      // tax context
      let companyGstin: string | null = null; let companyState: string | null = null;
      try { const [co] = await conn.query<RowDataPacket[]>('SELECT gstin,state,stateCode FROM companies WHERE id=? LIMIT 1',[user.companyId]); if (co[0]) { companyGstin = co[0].gstin ? String(co[0].gstin):null; companyState = (co[0].state ? String(co[0].state) : (co[0].stateCode?String(co[0].stateCode):null)); } } catch {}
      const supply = supplyTypeFor({ supplierState: asString(body.contractorState,100), recipientGstin: companyGstin, recipientState: companyState });
      const intraState = supply.supplyType === 'UNKNOWN' ? null : supply.supplyType === 'INTRA';

      let gross = 0, taxAmount = 0, cgst = 0, sgst = 0, igst = 0;
      const items: any[] = [];
      for (const raw of rawItems) {
        const r = raw as Record<string, unknown>;
        const qty = asPositiveNumber(r.quantity); const rate = asNonNegativeNumber(r.rate);
        if (!qty || rate === null) throw Object.assign(new Error('Each item needs positive quantity and non-negative rate'), { status: 400 });
        const amount = r2(qty * rate);
        const taxPercent = asNonNegativeNumber(r.taxPercent) ?? 0;
        let lC=0,lS=0,lI=0,lT=0;
        if (taxPercent > 0) {
          const split = gstSplit({ taxableAmount: amount, rate: { ratePercent: taxPercent, taxCategory: 'TAXABLE' } as any, intraState });
          lC = Number(split.cgstAmount); lS = Number(split.sgstAmount) + Number(split.utgstAmount); lI = Number(split.igstAmount); lT = Number(split.totalTax);
        }
        gross = r2(gross + amount); taxAmount = r2(taxAmount + lT); cgst = r2(cgst+lC); sgst=r2(sgst+lS); igst=r2(igst+lI);
        items.push({ workerName: asString(r.workerName,120), workDescription: asString(r.workDescription,255) || asString(r.description,255), uom: asString(r.uom,30) || 'DAY', quantity: qty, rate, amount, hsn: asString(r.hsn,20), taxPercent, cgstAmount:lC, sgstAmount:lS, igstAmount:lI });
      }
      const deductions = r2(asNonNegativeNumber(body.deductions) ?? 0);
      const netPayable = r2(gross + taxAmount - deductions);
      if (netPayable < 0) throw Object.assign(new Error('Net payable cannot be negative'), { status: 400 });

      let dueDate = asDateString(body.dueDate);
      const paymentTermsId = asId(body.paymentTermsId ?? body.paymentTermId);
      let termSnapshot: string | null = null;
      if (paymentTermsId) {
        const [termRows] = await conn.query<RowDataPacket[]>('SELECT * FROM payment_terms WHERE id=? AND companyId=?', [paymentTermsId, user.companyId]);
        if (!termRows[0]) throw Object.assign(new Error('Unknown payment term'), { status: 400 });
        if (!dueDate) { try { dueDate = dueDateFor(termRows[0] as any, billDate); } catch {} }
        try { termSnapshot = JSON.stringify(paymentTermSnapshot(termRows[0] as any, billDate)); } catch {}
      }

      const id = newId('lb');
      const docNo = await allocateDocumentNumber(conn, { companyId: user.companyId, docType: 'LB', fiscalYear: fiscalYearFor(), prefix: 'LB-' });
      await conn.query(
        `INSERT INTO labour_bills (id, companyId, docNo, billDate, contractorId, contractorName, projectId, departmentId, workLocationId, costCentreId, workOrderId, periodFrom, periodTo, grossAmount, taxAmount, cgstAmount, sgstAmount, igstAmount, deductions, netPayable, status, dueDate, paymentTermsId, paymentTermSnapshot, taxProfileId, taxSnapshot, remarks, createdBy, createdByName)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'DRAFT',?,?,?,?,?,?,?,?)`,
        [id, user.companyId, docNo, billDate, contractorId, contractorName, projectId, departmentId, workLocationId, costCentreId,
         asId(body.workOrderId), asDateString(body.periodFrom), asDateString(body.periodTo),
         gross, taxAmount, cgst, sgst, igst, deductions, netPayable, dueDate, paymentTermsId, termSnapshot,
         asId(body.taxProfileId), body.taxSnapshot ? JSON.stringify(body.taxSnapshot) : null, asString(body.remarks,1000), user.id, user.name]
      );
      for (const it of items) {
        await conn.query(
          `INSERT INTO labour_bill_items (id, companyId, labourBillId, workerName, workDescription, uom, quantity, rate, amount, hsn, taxPercent, cgstAmount, sgstAmount, igstAmount)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [newId('lbi'), user.companyId, id, it.workerName, it.workDescription, it.uom, it.quantity, it.rate, it.amount, it.hsn, it.taxPercent, it.cgstAmount, it.sgstAmount, it.igstAmount]
        );
      }
      return { id, docNo, grossAmount: gross, taxAmount, netPayable, dueDate };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

export const GET = tenantHandler(runGET);
export const POST = tenantHandler(runPOST);
