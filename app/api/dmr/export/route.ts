import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { d1Query } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { buildDmrListFilters, DMR_LIST_SELECT } from '@/lib/dmrEntriesDb';

const MAX_EXPORT_ROWS = 5000;

const COLUMNS: Array<{ header: string; key: string; width: number }> = [
  { header: 'DMR Number', key: 'docNo', width: 14 },
  { header: 'Receipt Date', key: 'materialReceiptDate', width: 13 },
  { header: 'Project', key: 'projectName', width: 22 },
  { header: 'Warehouse', key: 'warehouseName', width: 20 },
  { header: 'MRN Number', key: 'mrnNo', width: 14 },
  { header: 'GRN Number', key: 'grnNo', width: 14 },
  { header: 'Supplier', key: 'supplierName', width: 26 },
  { header: 'Material', key: 'firstMaterialName', width: 32 },
  { header: 'Lines', key: 'itemCount', width: 7 },
  { header: 'Qty', key: 'totalQty', width: 12 },
  { header: 'Tax Amount', key: 'taxAmount', width: 14 },
  { header: 'Bill Amount', key: 'totalAmount', width: 15 },
  { header: 'Entry Source', key: 'entrySource', width: 16 },
  { header: 'Status', key: 'status', width: 12 },
];

function fmtDate(v: unknown): string {
  if (!v) return '';
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? String(v).slice(0, 10) : d.toISOString().slice(0, 10);
}
function fmtNum(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v);
}

async function loadExportRows(companyId: string, sp: URLSearchParams) {
  const { conditions, params, sortSql } = buildDmrListFilters(companyId, sp);
  const where = `WHERE ${conditions.join(' AND ')}`;
  return d1Query<Record<string, unknown>>(
    `SELECT ${DMR_LIST_SELECT} FROM dmr_entries e ${where} ORDER BY ${sortSql} LIMIT ?`,
    [...params, MAX_EXPORT_ROWS],
  );
}

async function buildXlsx(rows: Record<string, unknown>[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Stock Inventory ERP';
  const ws = wb.addWorksheet('DMR Register');
  ws.columns = COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width }));
  ws.getRow(1).font = { bold: true };
  for (const r of rows) {
    ws.addRow({
      docNo: r.docNo ?? '',
      materialReceiptDate: fmtDate(r.materialReceiptDate),
      projectName: r.projectName ?? '',
      warehouseName: r.warehouseName ?? '',
      mrnNo: r.mrnNo ?? '',
      grnNo: r.grnNo ?? '',
      supplierName: r.supplierName ?? '',
      firstMaterialName: r.firstMaterialName ?? '',
      itemCount: Number(r.itemCount ?? 0),
      totalQty: Number(r.totalQty ?? 0),
      taxAmount: Number(r.taxAmount ?? 0),
      totalAmount: Number(r.totalAmount ?? 0),
      entrySource: r.entrySource ?? '',
      status: r.status ?? '',
    });
  }
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf as ArrayBuffer);
}

/** Minimal single-font PDF writer (no extra dependency) for register exports. */
function buildPdf(rows: Record<string, unknown>[]): Buffer {
  const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').replace(/[^\x20-\x7E]/g, '?');
  const lines: string[] = [];
  lines.push('Stock Inventory ERP - DMR Register');
  lines.push(`Generated: ${new Date().toISOString().slice(0, 19).replace('T', ' ')}  Records: ${rows.length}`);
  lines.push('');
  lines.push('DMR No | Date | Project | Warehouse | MRN | GRN | Supplier | Material | Qty | Tax | Bill Amt | Source | Status');
  lines.push('-'.repeat(150));
  for (const r of rows) {
    lines.push([
      r.docNo ?? '', fmtDate(r.materialReceiptDate), r.projectName ?? '', r.warehouseName ?? '',
      r.mrnNo ?? '', r.grnNo ?? '', r.supplierName ?? '', r.firstMaterialName ?? '',
      fmtNum(r.totalQty), fmtNum(r.taxAmount), fmtNum(r.totalAmount), r.entrySource ?? '', r.status ?? '',
    ].map((v) => String(v)).join(' | ').slice(0, 300));
  }

  const perPage = 44;
  const pageCount = Math.max(1, Math.ceil(lines.length / perPage));
  const objects: string[] = [];
  const addObj = (body: string) => { objects.push(body); return objects.length; };

  const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pageIds: number[] = [];
  for (let p = 0; p < pageCount; p++) {
    const pageLines = lines.slice(p * perPage, (p + 1) * perPage);
    let content = 'BT /F1 8 Tf 36 800 Td 11 TL\n';
    pageLines.forEach((line, i) => {
      content += `(${escape(line)}) Tj${i < pageLines.length - 1 ? ' T*' : ''}\n`;
    });
    content += 'ET';
    const contentId = addObj(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    const pageId = addObj(`<< /Type /Page /Parent 0 0 R /MediaBox [0 0 842 595] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`);
    pageIds.push(pageId);
  }
  const pagesId = addObj(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`);
  const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  // Fix page parent references to the real Pages object id.
  for (const id of pageIds) {
    objects[id - 1] = objects[id - 1].replace('/Parent 0 0 R', `/Parent ${pagesId} 0 R`);
  }
  void catalogId;

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefPos = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'dmr', 'export');
    const sp = request.nextUrl.searchParams;
    const format = (sp.get('format') || 'xlsx').toLowerCase();
    if (!['xlsx', 'pdf'].includes(format)) {
      return NextResponse.json({ error: 'format must be xlsx or pdf' }, { status: 400 });
    }

    const rows = await loadExportRows(user.companyId, sp);
    const stamp = new Date().toISOString().slice(0, 10);

    if (format === 'pdf') {
      const buf = buildPdf(rows);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="dmr-register-${stamp}.pdf"`,
          'Cache-Control': 'private, no-store',
        },
      });
    }

    const buf = await buildXlsx(rows);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="dmr-register-${stamp}.xlsx"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET = tenantHandler(runGET);
