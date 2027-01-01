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
    const { pageSize, offset } = parsePagination(sp);
    const reconciliationType = sp.get('type') || 'mrn';
    const batchId = sp.get('batchId');
    const dateFrom = sp.get('dateFrom');
    const dateTo = sp.get('dateTo');
    const vendor = sp.get('vendor');

    // Build conditions
    const conditions: string[] = ['r.batchId IN (SELECT b.id FROM dmr_import_batches b WHERE b.companyId = ?)'];
    const params: (string | number)[] = [user.companyId];

    if (batchId) { conditions.push('r.batchId = ?'); params.push(batchId); }
    if (vendor) { conditions.push('r.vendorRaw LIKE ?'); params.push(`%${vendor}%`); }
    if (dateFrom) { conditions.push('r.receiptDateParsed >= ?'); params.push(dateFrom); }
    if (dateTo) { conditions.push('r.receiptDateParsed <= ?'); params.push(dateTo); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const reconciliationData: Record<string, unknown> = { reconciliationType, generatedAt: new Date().toISOString() };

    switch (reconciliationType) {
      case 'mrn': {
        // Reconcile DMR MRNs against actual MRN/GRN records
        // Find DMR MRNs that don't have corresponding GRN/MRN in the system
        const mrnReconciliation = await fetchRows(
          `SELECT 
              r.legacyMrnNo as dmrMrnNo,
              r.receiptDateParsed as dmrDate,
              r.vendorRaw as vendor,
              r.gateEntryNo,
              r.challanNo,
              r.billNo,
              r.vehicleRaw as vehicle,
              COUNT(*) as dmrLineCount,
              SUM(r.qty) as dmrTotalQty,
              SUM(r.billAmount) as dmrTotalBillAmount,
              -- Check if MRN exists in mrn_receipts
              CASE WHEN mr.id IS NOT NULL THEN 'EXISTS' ELSE 'MISSING' END as mrnStatus,
              mr.docNo as systemMrnNo,
              mr.status as systemMrnStatus,
              -- Check if a GRN exists for the same legacy MRN reference.
              -- GRN is matched directly on its mrnNo so the link still resolves
              -- when the live MRN receipt row has not been created yet.
              CASE WHEN MAX(gr.id) IS NOT NULL THEN 'LINKED' ELSE 'NOT LINKED' END as grnStatus,
              MAX(gr.docNo) as systemGrnNo,
              MAX(gr.status) as systemGrnStatus
            FROM dmr_import_rows r
            LEFT JOIN mrn_receipts mr ON mr.docNo = r.legacyMrnNo AND mr.companyId = ?
            LEFT JOIN grn_receipts gr ON gr.mrnNo = r.legacyMrnNo AND gr.companyId = ?
            ${where}
           GROUP BY r.legacyMrnNo, r.receiptDateParsed, r.vendorRaw, r.gateEntryNo, r.challanNo, r.billNo, r.vehicleRaw, mr.id
           ORDER BY r.receiptDateParsed DESC
           LIMIT ? OFFSET ?`,
          [user.companyId, user.companyId, ...params, pageSize, offset]
        );

        const [{ total }] = await fetchRows(
          `SELECT COUNT(DISTINCT r.legacyMrnNo) AS total FROM dmr_import_rows r ${where}`,
          params
        );

        reconciliationData.mrnReconciliation = mrnReconciliation;
        reconciliationData.total = total;
        reconciliationData.page = Math.floor(offset / pageSize) + 1;
        reconciliationData.pageSize = pageSize;
        break;
      }

      case 'material': {
        // Reconcile DMR materials against GRN/MIS stock movements
        const materialReconciliation = await fetchRows(
          `SELECT 
              r.materialName as material,
              r.unitRaw as unit,
              SUM(r.qty) as dmrQty,
              SUM(r.amount) as dmrAmount,
              -- Get stock ledger entries for this material
              (SELECT COALESCE(SUM(sl.qtyDelta), 0) 
               FROM stock_ledger sl 
               JOIN products p ON p.id = sl.productId 
               WHERE p.name = r.materialName AND sl.sourceType IN ('GRN', 'MRN') 
               AND sl.companyId = ?) as grnQty,
              (SELECT COALESCE(SUM(sl.qtyDelta), 0) 
               FROM stock_ledger sl 
               JOIN products p ON p.id = sl.productId 
               WHERE p.name = r.materialName AND sl.sourceType IN ('MIS', 'ISSUE') 
               AND sl.companyId = ?) as issuedQty,
              -- Current stock
              (SELECT COALESCE(i.availableQuantity, 0) 
               FROM inventory i 
               JOIN products p ON p.id = i.productId 
               WHERE p.name = r.materialName AND i.companyId = ?) as currentStock
           FROM dmr_import_rows r
           ${where}
           GROUP BY r.materialName, r.unitRaw
           ORDER BY dmrQty DESC
           LIMIT ? OFFSET ?`,
          [user.companyId, user.companyId, user.companyId, ...params, pageSize, offset]
        );

        const [{ total }] = await fetchRows(
          `SELECT COUNT(DISTINCT r.materialName) AS total FROM dmr_import_rows r ${where}`,
          params
        );

        reconciliationData.materialReconciliation = materialReconciliation;
        reconciliationData.total = total;
        reconciliationData.page = Math.floor(offset / pageSize) + 1;
        reconciliationData.pageSize = pageSize;
        break;
      }

      case 'vendor': {
        // Reconcile DMR vendor bills against supplier invoices/GRN
        try {
          const vendorReconciliation = await fetchRows(
            `SELECT 
                r.vendorRaw as vendor,
                SUM(r.billAmount) as dmrBillAmount,
                SUM(r.freightAmount) as dmrFreight,
                SUM(r.gstAmount) as dmrGst,
                COUNT(DISTINCT r.legacyMrnNo) as dmrMrnCount,
                -- Get supplier invoice totals
                (SELECT COALESCE(SUM(si.totalAmount), 0) 
                 FROM supplier_invoices si 
                 WHERE si.supplierName LIKE r.vendorRaw AND si.companyId = ? AND si.status <> 'CANCELLED') as invoiceAmount,
                -- Get GRN totals for this vendor (sum of acceptedQty * rate)
                (SELECT COALESCE(SUM(gi.acceptedQty * gi.rate), 0) 
                 FROM grn_items gi
                 JOIN grn_receipts gr ON gr.id = gi.grnId
                 WHERE gr.supplierName LIKE r.vendorRaw AND gr.companyId = ?) as grnAmount
            FROM dmr_import_rows r
            ${where}
            GROUP BY r.vendorRaw
            ORDER BY dmrBillAmount DESC
            LIMIT ? OFFSET ?`,
            [user.companyId, user.companyId, ...params, pageSize, offset]
          );
  
          const [{ total }] = await fetchRows(
            `SELECT COUNT(DISTINCT r.vendorRaw) AS total FROM dmr_import_rows r ${where}`,
            params
          );
  
          reconciliationData.vendorReconciliation = vendorReconciliation;
          reconciliationData.total = total;
          reconciliationData.page = Math.floor(offset / pageSize) + 1;
          reconciliationData.pageSize = pageSize;
        } catch (err) {
          console.error('Vendor reconciliation error:', err);
          throw err;
        }
        break;
      }

      case 'exceptions': {
        // Reconcile exceptions - show resolved vs unresolved
        const exceptionReconciliation = await fetchRows(
          `SELECT 
              e.id, e.batchId, b.fileName as batchFileName, e.severity, e.code, e.message,
              e.resolved, e.resolution, e.resolvedBy, e.resolvedAt,
              r.legacyMrnNo, r.rowNumber, r.vendorRaw as vendor, r.materialName as material,
              CASE 
                WHEN e.resolved = 1 THEN 'RESOLVED'
                WHEN e.severity = 'ERROR' THEN 'UNRESOLVED_ERROR'
                WHEN e.severity = 'WARNING' THEN 'UNRESOLVED_WARNING'
                ELSE 'PENDING'
              END as reconciliationStatus
           FROM dmr_import_exceptions e
           LEFT JOIN dmr_import_rows r ON r.id = e.rowId
           LEFT JOIN dmr_import_batches b ON b.id = e.batchId
           WHERE b.companyId = ?
           ${batchId ? 'AND e.batchId = ?' : ''}
           ${vendor ? 'AND r.vendorRaw LIKE ?' : ''}
           ${dateFrom ? 'AND r.receiptDateParsed >= ?' : ''}
           ${dateTo ? 'AND r.receiptDateParsed <= ?' : ''}
           ORDER BY e.resolved ASC, e.severity DESC, r.rowNumber ASC
           LIMIT ? OFFSET ?`,
          [user.companyId, ...(batchId ? [batchId] : []), ...(vendor ? [`%${vendor}%`] : []), pageSize, offset]
        );

        const baseParams: (string | number)[] = [user.companyId];
        if (batchId) baseParams.push(batchId);
        if (vendor) baseParams.push(`%${vendor}%`);
        if (dateFrom) baseParams.push(dateFrom);
        if (dateTo) baseParams.push(dateTo);

        const [{ total }] = await fetchRows(
          `SELECT COUNT(*) AS total FROM dmr_import_exceptions e
           LEFT JOIN dmr_import_rows r ON r.id = e.rowId
           LEFT JOIN dmr_import_batches b ON b.id = e.batchId
           WHERE b.companyId = ?
           ${batchId ? 'AND e.batchId = ?' : ''}
           ${vendor ? 'AND r.vendorRaw LIKE ?' : ''}
           ${dateFrom ? 'AND r.receiptDateParsed >= ?' : ''}
           ${dateTo ? 'AND r.receiptDateParsed <= ?' : ''}`,
          baseParams
        );

        reconciliationData.exceptionReconciliation = exceptionReconciliation;
        reconciliationData.total = total;
        reconciliationData.page = Math.floor(offset / pageSize) + 1;
        reconciliationData.pageSize = pageSize;
        break;
      }

      case 'summary': {
        // Overall reconciliation summary
        // First get batch IDs for this company
        const batchIds = await fetchRows(
          `SELECT id FROM dmr_import_batches WHERE companyId = ?`,
          [user.companyId]
        );
        const batchIdList = (batchIds as unknown as Array<{ id: string }>).map(b => b.id);
        
        let exceptionQueries = '';
        let batchParams: (string | number)[] = [];
        if (batchIdList.length > 0) {
          const batchIdPlaceholders = batchIdList.map(() => '?').join(',');
          batchParams = batchIdList;
          exceptionQueries = `
           UNION ALL
           SELECT 'Total Exceptions', (SELECT COUNT(*) FROM dmr_import_exceptions e WHERE e.batchId IN (${batchIdPlaceholders}))
           UNION ALL
           SELECT 'Resolved Exceptions', (SELECT COUNT(*) FROM dmr_import_exceptions e WHERE e.resolved = 1 AND e.batchId IN (${batchIdPlaceholders}))
           UNION ALL
           SELECT 'Unresolved Errors', (SELECT COUNT(*) FROM dmr_import_exceptions e WHERE e.resolved = 0 AND e.severity = 'ERROR' AND e.batchId IN (${batchIdPlaceholders}))
           UNION ALL
           SELECT 'Unresolved Warnings', (SELECT COUNT(*) FROM dmr_import_exceptions e WHERE e.resolved = 0 AND e.severity = 'WARNING' AND e.batchId IN (${batchIdPlaceholders}))`;
        } else {
          exceptionQueries = `
           UNION ALL
           SELECT 'Total Exceptions', 0
           UNION ALL
           SELECT 'Resolved Exceptions', 0
           UNION ALL
           SELECT 'Unresolved Errors', 0
           UNION ALL
           SELECT 'Unresolved Warnings', 0`;
        }

        try {
          // The query has 9 WHERE clauses (one for each UNION ALL part before exception queries)
          // So we need to pass the companyId 9 times
          const companyIdParams = new Array(9).fill(user.companyId);
          
          const summary = await fetchRows(
            `SELECT 
                'Total DMR Rows' as metric, COUNT(*) as value FROM dmr_import_rows r ${where}
             UNION ALL
             SELECT 'Valid Rows', SUM(CASE WHEN r.validationStatus = 'VALID' THEN 1 ELSE 0 END) FROM dmr_import_rows r ${where}
             UNION ALL
             SELECT 'Warning Rows', SUM(CASE WHEN r.validationStatus = 'WARNING' THEN 1 ELSE 0 END) FROM dmr_import_rows r ${where}
             UNION ALL
             SELECT 'Error Rows', SUM(CASE WHEN r.validationStatus = 'ERROR' THEN 1 ELSE 0 END) FROM dmr_import_rows r ${where}
             UNION ALL
             SELECT 'Unique MRNs', COUNT(DISTINCT r.legacyMrnNo) FROM dmr_import_rows r ${where}
             UNION ALL
             SELECT 'Unique Vendors', COUNT(DISTINCT r.vendorRaw) FROM dmr_import_rows r ${where}
             UNION ALL
             SELECT 'Unique Materials', COUNT(DISTINCT r.materialName) FROM dmr_import_rows r ${where}
             UNION ALL
             SELECT 'Total DMR Qty', COALESCE(SUM(r.qty), 0) FROM dmr_import_rows r ${where}
             UNION ALL
             SELECT 'Total DMR Bill Amount', COALESCE(SUM(r.billAmount), 0) FROM dmr_import_rows r ${where}
             ${exceptionQueries}`,
            [...companyIdParams, ...batchParams, ...batchParams, ...batchParams, ...batchParams]
          );
  
          reconciliationData.summary = summary;
        } catch (err) {
          console.error('Reconciliation summary error:', err);
          throw err;
        }
        break;
      }

      default:
        return NextResponse.json({ error: 'Invalid reconciliation type. Supported types: mrn, material, vendor, exceptions, summary' }, { status: 400 });
    }

    return NextResponse.json(reconciliationData);
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
