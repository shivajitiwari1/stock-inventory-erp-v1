import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId, asDateString, asNonNegativeNumber, asPositiveNumber } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId } from '@/services/stockService';
import { roundMoney, mulQtyRate } from '@/lib/money';
import { dueDateFor, paymentTermSnapshot } from '@/lib/paymentTerms';
import { gstSplit, supplyTypeFor, taxSnapshot as gstTaxSnapshot, isRateApplicable } from '@/lib/gst';
import { validateClassification } from '@/lib/classification';
import { isUnionTerritory } from '@/lib/finance';

const r2 = (n: number) => Number(roundMoney(n));

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'po', 'view');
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
              p.name AS projectName, d.name AS departmentName, t.name AS taxProfileName, pt.name AS paymentTermName
         FROM labour_bills b
         LEFT JOIN projects p ON p.id=b.projectId
         LEFT JOIN departments d ON d.id=b.departmentId
         LEFT JOIN tax_rates t ON t.id=b.taxProfileId
         LEFT JOIN payment_terms pt ON pt.id=b.paymentTermsId
        ${where} ORDER BY b.billDate DESC, b.createdAt DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );
    return NextResponse.json({ rows, total, page, pageSize });
  } catch (err) { return handleApiError(err); }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'po', 'add');
    const body = await request.json();
    const billDate = asDateString(body.billDate) ?? new Date().toISOString().slice(0,10);
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];
    if (!rawItems.length || rawItems.length > 200) return NextResponse.json({ error: 'Provide 1-200 line items' }, { status: 400 });

    const result = await withTransaction(async (conn) => {
      const q = async (sql: string, params: unknown[]) => {
        const [rows] = await conn.query<RowDataPacket[]>(sql, params);
        return rows as Record<string, unknown>[];
      };

      const contractorId = asId(body.contractorId);
      let contractorName = asString(body.contractorName, 255);
      let contractorGstin: string | null = null;
      let contractorState: string | null = asString(body.contractorState, 100);
      if (contractorId) {
        // Contractors master: GST number is gstNo (there is no gstin column).
        const [cRows] = await conn.query<RowDataPacket[]>('SELECT id, name, gstNo, state, status FROM contractors WHERE id = ? AND companyId = ?', [contractorId, user.companyId]);
        if (!cRows[0]) throw Object.assign(new Error('Unknown contractor'), { status: 400 });
        if (cRows[0].status && String(cRows[0].status).toUpperCase() !== 'ACTIVE') throw Object.assign(new Error('Contractor is not active'), { status: 409 });
        contractorName = contractorName || String(cRows[0].name ?? '');
        contractorGstin = cRows[0].gstNo ? String(cRows[0].gstNo) : null;
        contractorState = cRows[0].state ? String(cRows[0].state) : contractorState;
      }
      if (!contractorName) throw Object.assign(new Error('contractorId or contractorName is required'), { status: 400 });

      const classification = await validateClassification(q, user.companyId, {
        projectId: body.projectId, departmentId: body.departmentId,
        workLocationId: body.workLocationId, costCentreId: body.costCentreId,
      });

      // GST slab from Tax Configuration (effective-dated, company-scoped).
      let slabRate = 0;
      let taxProfile: Record<string, unknown> | null = null;
      const taxProfileId = asId(body.taxProfileId);
      if (taxProfileId) {
        const [rateRows] = await conn.query<RowDataPacket[]>('SELECT * FROM tax_rates WHERE id = ? AND companyId = ?', [taxProfileId, user.companyId]);
        if (!rateRows[0]) throw Object.assign(new Error('Unknown tax profile for this company'), { status: 400 });
        taxProfile = rateRows[0] as unknown as Record<string, unknown>;
        if (!isRateApplicable(taxProfile as never, billDate)) {
          throw Object.assign(new Error(`Tax profile ${String(taxProfile.code ?? taxProfileId)} is not effective on ${billDate}`), { status: 400 });
        }
        slabRate = Number(taxProfile.ratePercent ?? 0);
      }

      // Place of supply: supplier (contractor) vs recipient (company) GSTIN/state.
      const [company] = await conn.query<RowDataPacket[]>('SELECT gstin, state FROM companies WHERE id = ? LIMIT 1', [user.companyId]);
      const supply = supplyTypeFor({
        supplierGstin: contractorGstin,
        recipientGstin: company[0]?.gstin ? String(company[0].gstin) : null,
        supplierState: contractorState,
        recipientState: company[0]?.state ? String(company[0].state) : null,
      });
      const intraState = supply.supplyType === 'UNKNOWN' ? null : supply.supplyType === 'INTRA';
      const recipientIsUt = isUnionTerritory(company[0]?.state ? String(company[0].state) : null, company[0]?.gstin ? String(company[0].gstin) : null);

      let gross = 0, taxAmount = 0, cgst = 0, sgst = 0, utgst = 0, igst = 0;
      const items: Array<Record<string, unknown>> = [];
      for (const raw of rawItems) {
        const r = raw as Record<string, unknown>;
        const qty = asPositiveNumber(r.quantity); const rate = asNonNegativeNumber(r.rate);
        if (!qty || rate === null) throw Object.assign(new Error('Each item needs positive quantity and non-negative rate'), { status: 400 });
        const amount = Number(mulQtyRate(qty, rate));
        const taxPercent = asNonNegativeNumber(r.taxPercent) ?? slabRate;
        let lC = 0, lS = 0, lU = 0, lI = 0, lT = 0;
        if (taxPercent > 0) {
          const split = gstSplit({ taxableAmount: amount, rate: { ...(taxProfile ?? {}), ratePercent: taxPercent, taxCategory: String(taxProfile?.taxCategory ?? 'TAXABLE') } as never, intraState, isUnionTerritory: recipientIsUt });
          lC = Number(split.cgstAmount); lS = Number(split.sgstAmount); lU = Number(split.utgstAmount); lI = Number(split.igstAmount); lT = Number(split.totalTax);
        }
        gross = r2(gross + amount); taxAmount = r2(taxAmount + lT);
        cgst = r2(cgst + lC); sgst = r2(sgst + lS); utgst = r2(utgst + lU); igst = r2(igst + lI);
        items.push({
          workerName: asString(r.workerName, 120), workDescription: asString(r.workDescription, 255) || asString(r.description, 255),
          uom: asString(r.uom, 30) || 'DAY', quantity: qty, rate, amount, hsn: asString(r.hsn, 20),
          taxPercent, cgstAmount: lC, sgstAmount: lS, igstAmount: lI,
        });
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
        if (!dueDate) {
          try { dueDate = dueDateFor(termRows[0] as never, billDate); }
          catch (e) { throw Object.assign(new Error((e as Error).message), { status: 400 }); }
        }
        termSnapshot = JSON.stringify(paymentTermSnapshot(termRows[0] as never, billDate));
      }

      const docTaxSnapshot = taxProfile
        ? JSON.stringify({ ...gstTaxSnapshot(taxProfile as never, { taxableAmount: String(gross), ratePercent: String(slabRate), supplyType: supply.supplyType === 'UNKNOWN' ? 'NONE' : supply.supplyType, cgstAmount: String(cgst), sgstAmount: String(sgst), utgstAmount: String(utgst), igstAmount: String(igst), totalTax: String(taxAmount), totalWithTax: String(r2(gross + taxAmount)), category: String(taxProfile.taxCategory ?? 'TAXABLE') as never }), supplyResolution: supply.reason })
        : null;

      const id = newId('lb');
      const docNo = await allocateDocumentNumber(conn, { companyId: user.companyId, docType: 'LB', fiscalYear: fiscalYearFor(), prefix: 'LB-' });
      // 31 columns, one literal status, 30 placeholders, 30 parameters - keep in sync.
      await conn.query(
        `INSERT INTO labour_bills (id, companyId, docNo, billDate, contractorId, contractorName, projectId, departmentId, workLocationId, costCentreId,
                                   workOrderId, periodFrom, periodTo, grossAmount, taxAmount, cgstAmount, sgstAmount, utgstAmount, igstAmount, deductions,
                                   netPayable, totalAmount, status, dueDate, paymentTermsId, paymentTermSnapshot, taxProfileId, taxSnapshot, remarks, createdBy, createdByName)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'DRAFT',?,?,?,?,?,?,?,?)`,
        [id, user.companyId, docNo, billDate, contractorId, contractorName,
         classification.projectId ?? null, classification.departmentId ?? null, classification.workLocationId ?? null, classification.costCentreId ?? null,
         asId(body.workOrderId), asDateString(body.periodFrom), asDateString(body.periodTo),
         gross, taxAmount, cgst, sgst, utgst, igst, deductions, netPayable, r2(gross + taxAmount),
         dueDate, paymentTermsId, termSnapshot, taxProfileId, docTaxSnapshot, asString(body.remarks, 1000), user.id, user.name]
      );
      for (const it of items) {
        await conn.query(
          `INSERT INTO labour_bill_items (id, companyId, labourBillId, workerName, workDescription, uom, quantity, rate, amount, hsn, taxPercent, cgstAmount, sgstAmount, igstAmount)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [newId('lbi'), user.companyId, id, it.workerName, it.workDescription, it.uom, it.quantity, it.rate, it.amount, it.hsn, it.taxPercent, it.cgstAmount, it.sgstAmount, it.igstAmount]
        );
      }
      return { id, docNo, grossAmount: gross, taxAmount, cgstAmount: cgst, sgstAmount: sgst, utgstAmount: utgst, igstAmount: igst, netPayable, dueDate, supplyType: supply.supplyType };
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
