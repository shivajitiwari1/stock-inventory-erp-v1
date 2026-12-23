import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { buildPaymentReport, buildContractorRegister } from '@/lib/paymentReports';

const TITLES: Record<string, string> = { aging: 'Payment Aging', outstanding: 'Outstanding by Party', upcoming: 'Upcoming Payments', contractor: 'Contractor Register' };

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'reports', 'view');
    const sp = request.nextUrl.searchParams;
    const type = ['aging', 'outstanding', 'upcoming', 'contractor'].includes(String(sp.get('type'))) ? String(sp.get('type')) : 'aging';
    const filters = { asOf: sp.get('asOf') ?? undefined, projectId: sp.get('projectId') ?? undefined, party: sp.get('party') ?? undefined };
    const asOf = filters.asOf && /^\d{4}-\d{2}-\d{2}$/.test(filters.asOf) ? filters.asOf : new Date().toISOString().slice(0, 10);

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(TITLES[type]);
    ws.addRow([`${TITLES[type]} (as of ${asOf})`]).font = { bold: true, size: 13 };
    ws.addRow([]);

    if (type === 'contractor') {
      const rows = await buildContractorRegister(user.companyId, filters);
      ws.addRow(['WO No', 'Contractor', 'Project', 'Status', 'BOQ total', 'Billed gross', 'Retention', 'Net billed', 'Paid', 'Outstanding', 'Unbilled']).font = { bold: true };
      for (const r of rows) ws.addRow([String(r.woNo ?? ''), String(r.contractorName ?? ''), String(r.projectName ?? ''), String(r.status ?? ''), Number(r.boqTotal ?? 0), Number(r.billedGross ?? 0), Number(r.retention ?? 0), Number(r.netBilled ?? 0), Number(r.paidAmount ?? 0), Number(r.outstanding ?? 0), Number(r.unbilled ?? 0)]);
      ws.columns.forEach((col) => { col.width = 20; });
      const buffer = await wb.xlsx.writeBuffer();
      return new NextResponse(buffer as ArrayBuffer, { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="contractor-register-${asOf}.xlsx"` } });
    }

    const report = await buildPaymentReport(user.companyId, type, filters);

    if (type === 'aging') {
      ws.addRow(['Aging bucket', 'Bills', 'Outstanding amount']).font = { bold: true };
      for (const r of report.rows as { bucket: string; bills: number; amount: number }[]) ws.addRow([r.bucket, r.bills, r.amount]);
    } else if (type === 'outstanding') {
      ws.addRow(['Party', 'Type', 'Bills', 'Outstanding', 'Overdue']).font = { bold: true };
      for (const r of report.rows as { partyName: string; partyType: string; bills: number; outstanding: number; overdue: number }[]) ws.addRow([r.partyName, r.partyType, r.bills, r.outstanding, r.overdue]);
    } else {
      ws.addRow(['Due date', 'Party', 'Bill', 'Project', 'Outstanding', 'Status']).font = { bold: true };
      for (const r of report.rows as Array<Record<string, unknown>>) ws.addRow([String(r.dueDate ?? ''), String(r.partyName ?? ''), String(r.sourceNo ?? ''), String(r.projectName ?? ''), Number(r.outstanding ?? 0), String(r.paymentStatus ?? '')]);
    }
    ws.columns.forEach((col) => { col.width = 24; });

    const buffer = await wb.xlsx.writeBuffer();
    return new NextResponse(buffer as ArrayBuffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="payment-${type}-${report.asOf}.xlsx"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET=tenantHandler(runGET)
