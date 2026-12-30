import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';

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
    const reportType = sp.get('type') || 'summary';
    const dateFrom = sp.get('dateFrom');
    const dateTo = sp.get('dateTo');
    const batchId = sp.get('batchId');
    const vendor = sp.get('vendor');
    const material = sp.get('material');
    const mrn = sp.get('mrn');

    // Build conditions
    const conditions: string[] = ['r.batchId IN (SELECT b.id FROM dmr_import_batches b WHERE b.companyId = ?)'];
    const params: (string | number)[] = [user.companyId];

    if (batchId) { conditions.push('r.batchId = ?'); params.push(batchId); }
    if (vendor) { conditions.push('r.vendorRaw LIKE ?'); params.push(`%${vendor}%`); }
    if (material) { conditions.push('r.materialName LIKE ?'); params.push(`%${material}%`); }
    if (mrn) { conditions.push('r.legacyMrnNo LIKE ?'); params.push(`%${mrn}%`); }
    if (dateFrom) { conditions.push('r.receiptDateParsed >= ?'); params.push(dateFrom); }
    if (dateTo) { conditions.push('r.receiptDateParsed <= ?'); params.push(dateTo); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const reportData: Record<string, unknown> = { reportType, generatedAt: new Date().toISOString() };

    switch (reportType) {
      case 'summary': {
        // Overall summary report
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
              COUNT(DISTINCT r.legacyMrnNo) as uniqueMrns,
              COUNT(DISTINCT r.batchId) as uniqueBatches
           FROM dmr_import_rows r
           ${where}`,
          params
        );
        reportData.summary = summary[0] || {};

        // Vendor-wise summary
        const vendorSummary = await fetchRows(
          `SELECT 
              r.vendorRaw as vendor,
              COUNT(*) as rowCount,
              SUM(r.qty) as totalQty,
              SUM(r.amount) as totalAmount,
              SUM(r.billAmount) as totalBillAmount,
              SUM(r.freightAmount) as totalFreight,
              SUM(r.gstAmount) as totalGst,
              SUM(r.cgstAmount) as totalCgst,
              (COALESCE(SUM(r.gstAmount), 0) + COALESCE(SUM(r.cgstAmount), 0)) as totalTax
           FROM dmr_import_rows r
           ${where}
           GROUP BY r.vendorRaw
           ORDER BY totalBillAmount DESC
           LIMIT 20`,
          params
        );
        reportData.vendorSummary = vendorSummary;

        // Material-wise summary
        const materialSummary = await fetchRows(
          `SELECT 
              r.materialName as material,
              COUNT(*) as rowCount,
              SUM(r.qty) as totalQty,
              SUM(r.amount) as totalAmount,
              SUM(r.billAmount) as totalBillAmount,
              AVG(r.rate) as avgRate
           FROM dmr_import_rows r
           ${where}
           GROUP BY r.materialName
           ORDER BY totalBillAmount DESC
           LIMIT 20`,
          params
        );
        reportData.materialSummary = materialSummary;

        // Monthly trend
        const monthlyTrend = await fetchRows(
          `SELECT 
              DATE_FORMAT(r.receiptDateParsed, '%Y-%m') as month,
              COUNT(*) as rowCount,
              SUM(r.qty) as totalQty,
              SUM(r.billAmount) as totalBillAmount
           FROM dmr_import_rows r
           ${where}
           AND r.receiptDateParsed IS NOT NULL
           GROUP BY DATE_FORMAT(r.receiptDateParsed, '%Y-%m')
           ORDER BY month DESC
           LIMIT 12`,
          params
        );
        reportData.monthlyTrend = monthlyTrend;
        break;
      }

      case 'vendor': {
        // Detailed vendor report
        const vendorReport = await fetchRows(
          `SELECT 
              r.vendorRaw as vendor,
              r.legacyMrnNo as mrnNo,
              r.receiptDateParsed as receiptDate,
              r.materialName as material,
              r.unitRaw as unit,
              r.qty,
              r.rate,
              r.amount,
              r.freightAmount as freight,
              r.gstAmount as gst,
              r.billAmount,
              r.validationStatus
           FROM dmr_import_rows r
           ${where}
           ORDER BY r.vendorRaw, r.receiptDateParsed DESC
           LIMIT 500`,
          params
        );
        reportData.vendorReport = vendorReport;
        break;
      }

      case 'material': {
        // Detailed material report
        const materialReport = await fetchRows(
          `SELECT 
              r.materialName as material,
              r.legacyMrnNo as mrnNo,
              r.receiptDateParsed as receiptDate,
              r.vendorRaw as vendor,
              r.unitRaw as unit,
              r.qty,
              r.rate,
              r.amount,
              r.billAmount,
              r.validationStatus
           FROM dmr_import_rows r
           ${where}
           ORDER BY r.materialName, r.receiptDateParsed DESC
           LIMIT 500`,
          params
        );
        reportData.materialReport = materialReport;
        break;
      }

      case 'mrn': {
        // MRN-wise report
        const mrnReport = await fetchRows(
          `SELECT 
              r.legacyMrnNo as mrnNo,
              r.receiptDateParsed as receiptDate,
              r.vendorRaw as vendor,
              r.gateEntryNo,
              r.challanNo,
              r.billNo,
              r.vehicleRaw as vehicle,
              COUNT(*) as lineCount,
              SUM(r.qty) as totalQty,
              SUM(r.amount) as totalAmount,
              SUM(r.billAmount) as totalBillAmount,
              SUM(r.freightAmount) as totalFreight,
              SUM(r.gstAmount) as totalGst,
              SUM(CASE WHEN r.validationStatus = 'ERROR' THEN 1 ELSE 0 END) as errorLines
           FROM dmr_import_rows r
           ${where}
           GROUP BY r.legacyMrnNo, r.receiptDateParsed, r.vendorRaw, r.gateEntryNo, r.challanNo, r.billNo, r.vehicleRaw
           ORDER BY r.receiptDateParsed DESC
           LIMIT 100`,
          params
        );
        reportData.mrnReport = mrnReport;
        break;
      }

      case 'exceptions': {
        // Exception report
        const exceptionReport = await fetchRows(
          `SELECT 
              e.id, e.batchId, b.fileName as batchFileName, e.severity, e.code, e.message,
              e.resolved, e.resolution, e.resolvedBy, e.resolvedAt,
              r.legacyMrnNo, r.rowNumber, r.vendorRaw as vendor, r.materialName as material
           FROM dmr_import_exceptions e
           LEFT JOIN dmr_import_rows r ON r.id = e.rowId
           LEFT JOIN dmr_import_batches b ON b.id = e.batchId
           WHERE b.companyId = ?
           ${batchId ? 'AND e.batchId = ?' : ''}
           ${vendor ? 'AND r.vendorRaw LIKE ?' : ''}
           ${dateFrom ? 'AND r.receiptDateParsed >= ?' : ''}
           ${dateTo ? 'AND r.receiptDateParsed <= ?' : ''}
           ORDER BY e.resolved ASC, e.severity DESC, r.rowNumber ASC
           LIMIT 500`,
          [user.companyId, ...(batchId ? [batchId] : []), ...(vendor ? [`%${vendor}%`] : []), ...(dateFrom ? [dateFrom] : []), ...(dateTo ? [dateTo] : [])]
        );
        reportData.exceptionReport = exceptionReport;
        break;
      }

      case 'batch': {
        // Batch summary report
        const batchReport = await fetchRows(
          `SELECT 
              b.id, b.fileName, b.fileSha256, b.fileSize, b.status, b.importMode,
              b.operatorName, b.totalRows, b.validRows, b.warningRows, b.errorRows, b.createdAt,
              COUNT(e.id) as exceptionCount,
              SUM(CASE WHEN e.resolved = 1 THEN 1 ELSE 0 END) as resolvedCount,
              SUM(r.qty) as totalQty,
              SUM(r.amount) as totalAmount,
              SUM(r.billAmount) as totalBillAmount
           FROM dmr_import_batches b
           LEFT JOIN dmr_import_exceptions e ON e.batchId = b.id
           LEFT JOIN dmr_import_rows r ON r.batchId = b.id
           WHERE b.companyId = ?
           ${batchId ? 'AND b.id = ?' : ''}
           GROUP BY b.id
           ORDER BY b.createdAt DESC
           LIMIT 50`,
          batchId ? [user.companyId, batchId] : [user.companyId]
        );
        reportData.batchReport = batchReport;
        break;
      }

      default:
        return NextResponse.json({ error: 'Invalid report type. Supported types: summary, vendor, material, mrn, exceptions, batch' }, { status: 400 });
    }

    return NextResponse.json(reportData);
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)