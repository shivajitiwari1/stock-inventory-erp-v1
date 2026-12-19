import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';

/**
 * Read-only DMR historical register (never mutates stock).
 * Tenant-scoped, server-paginated, filterable.
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'dmr', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);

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

    const [{ total }] = await d1Query<{ total: number }>(
      `SELECT COUNT(*) AS total FROM dmr_import_rows r ${where}`,
      params
    );

    const rows = await d1Query(
      `SELECT r.id, r.sheetName, r.rowNumber, r.legacyMrnNo, r.receiptDateRaw, r.receiptDateParsed,
              r.vehicleRaw, r.gateEntryNo, r.challanNo, r.billNo, r.vendorRaw, r.descriptionRaw,
              r.billingName, r.materialName, r.measurement, r.unitRaw, r.qty, r.rate, r.amount,
              r.taxPercent, r.gstAmount, r.cgstAmount, r.freightAmount, r.billAmount,
              r.remarkRaw, r.validationStatus, r.issueCodes
       FROM dmr_import_rows r
       ${where}
       ORDER BY r.rowNumber ASC
       LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );

    return NextResponse.json({ rows, total, page, pageSize });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
