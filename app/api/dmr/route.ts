import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';

/** Rows-only helper: mysql2 pool.query returns [rows, fields]. */
async function fetchRows<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const [rows] = await getPool().query(sql, params);
  return rows as T[];
}

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'dmr', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);


    // Build conditions for filtering
    const conditions: string[] = ['r.batchId IN (SELECT b.id FROM dmr_import_batches b WHERE b.companyId = ?)'];
    const params: (string | number)[] = [user.companyId];

    const batchId = sp.get('batchId');
    if (batchId) { conditions.push('r.batchId = ?'); params.push(batchId); }

    const status = sp.get('status');
    if (status) { conditions.push('r.validationStatus = ?'); params.push(status); }

    const mrn = sp.get('mrn');
    if (mrn) { conditions.push('r.legacyMrnNo LIKE ?'); params.push(`%${mrn}%`); }

    const vendor = sp.get('vendor');
    if (vendor) { conditions.push('r.vendorRaw LIKE ?'); params.push(`%${vendor}%`); }

    const unit = sp.get('unit');
    if (unit) { conditions.push('r.unitRaw = ?'); params.push(unit); }

    const dateFrom = sp.get('dateFrom');
    if (dateFrom) { conditions.push('r.receiptDateParsed >= ?'); params.push(dateFrom); }

    const dateTo = sp.get('dateTo');
    if (dateTo) { conditions.push('r.receiptDateParsed <= ?'); params.push(dateTo); }

    const search = sp.get('search');
    if (search) {
      conditions.push('(r.legacyMrnNo LIKE ? OR r.vendorRaw LIKE ? OR r.descriptionRaw LIKE ? OR r.billNo LIKE ? OR r.challanNo LIKE ?)');
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern, pattern, pattern);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    // Get total count
    const [{ total }] = await fetchRows(
      `SELECT COUNT(*) AS total FROM dmr_import_rows r ${where}`,
      params
    );

    // Get register rows with summary fields
    const rows = await fetchRows(
      `SELECT r.id, r.sheetName, r.rowNumber, r.legacyMrnNo, r.receiptDateRaw, r.receiptDateParsed,
              r.vehicleRaw, r.gateEntryNo, r.challanNo, r.billNo, r.vendorRaw, r.descriptionRaw,
              r.billingName, r.materialName, r.measurement, r.unitRaw, r.qty, r.rate, r.amount,
              r.taxPercent, r.gstAmount, r.cgstAmount, r.freightAmount, r.billAmount,
              r.remarkRaw, r.validationStatus, r.issueCodes,
              b.fileName as batchFileName, b.importMode as batchImportMode
       FROM dmr_import_rows r
       LEFT JOIN dmr_import_batches b ON b.id = r.batchId
       ${where}
       ORDER BY r.receiptDateParsed DESC, r.rowNumber ASC
       LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );

    // Get summary statistics for the register header
    const summary = await fetchRows(
      `SELECT 
          COUNT(*) as totalRows,
          SUM(CASE WHEN r.validationStatus = 'VALID' THEN 1 ELSE 0 END) as validRows,
          SUM(CASE WHEN r.validationStatus = 'WARNING' THEN 1 ELSE 0 END) as warningRows,
          SUM(CASE WHEN r.validationStatus = 'ERROR' THEN 1 ELSE 0 END) as errorRows,
          SUM(r.qty) as totalQty,
          SUM(r.amount) as totalAmount,
          SUM(r.billAmount) as totalBillAmount,
          SUM(r.freightAmount) as totalFreight,
          SUM(r.gstAmount) as totalGst,
          SUM(r.cgstAmount) as totalCgst,
          (COALESCE(SUM(r.gstAmount), 0) + COALESCE(SUM(r.cgstAmount), 0)) as totalTax,
          COUNT(DISTINCT r.vendorRaw) as uniqueVendors,
          COUNT(DISTINCT r.materialName) as uniqueMaterials,
          COUNT(DISTINCT r.legacyMrnNo) as uniqueMrns
       FROM dmr_import_rows r
       ${where}`,
      params
    );

    // Get exception counts per batch for the register
    const batchExceptionCounts = await fetchRows(
      `SELECT b.id, b.fileName, b.status, b.totalRows, b.validRows, b.warningRows, b.errorRows,
              COUNT(e.id) as exceptionCount,
              SUM(CASE WHEN e.resolved = 1 THEN 1 ELSE 0 END) as resolvedCount
       FROM dmr_import_batches b
       LEFT JOIN dmr_import_exceptions e ON e.batchId = b.id
       WHERE b.companyId = ?
       GROUP BY b.id
       ORDER BY b.createdAt DESC`,
      [user.companyId]
    );

    return NextResponse.json({ 
      rows, 
      total, 
      page, 
      pageSize, 
      summary: summary[0] || {},
      batches: batchExceptionCounts
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)