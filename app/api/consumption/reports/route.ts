import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString, asId } from '@/lib/validation';

type Row = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0);
const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Inventory / project reports over REAL transaction data. Every figure has a
 * named basis; nothing is estimated or fabricated:
 *   committed = approved/issued PO line value (ordered qty x rate)
 *   received  = posted GRN accepted value (accepted qty x PO rate)
 *   consumed  = stock issue quantity net of returns (no costing engine yet)
 *   payable   = booked payable net amount; paid = payments recorded
 * Consumption figures are quantities in mixed units - they are line sums.
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'reports', 'view');
    const companyId = user.companyId;
    const sp = request.nextUrl.searchParams;
    const type = asString(sp.get('type'), 30) ?? 'department';

    const projectId = asId(sp.get('projectId'));
    const departmentId = asId(sp.get('departmentId'));
    const workLocationId = asId(sp.get('workLocationId'));
    const costCentreId = asId(sp.get('costCentreId'));
    const warehouseId = asId(sp.get('warehouseId'));
    const dateFrom = asString(sp.get('dateFrom'), 10);
    const dateTo = asString(sp.get('dateTo'), 10);

    const issueConditions: string[] = ['si.companyId = ?'];
    const issueParams: string[] = [companyId];
    for (const [value, column] of [
      [projectId, 'si.projectId'], [departmentId, 'si.departmentId'],
      [workLocationId, 'si.workLocationId'], [costCentreId, 'si.costCentreId'], [warehouseId, 'si.warehouseId'],
    ] as const) {
      if (value) { issueConditions.push(`${column} = ?`); issueParams.push(value); }
    }
    if (dateFrom) { issueConditions.push('si.issueDate >= ?'); issueParams.push(dateFrom); }
    if (dateTo) { issueConditions.push('si.issueDate <= ?'); issueParams.push(dateTo); }
    const issueWhere = issueConditions.join(' AND ');

    let rows: Row[] = [];
    let totals: Row = {};
    let note = '';
    let basis: Record<string, string> = {};

    if (type === 'department' || type === 'location') {
      const dimension = type === 'department'
        ? { column: 'si.departmentId', name: `COALESCE(d.name, 'Unspecified')`, join: 'LEFT JOIN departments d ON d.id = si.departmentId AND d.companyId = si.companyId', label: 'departmentName' }
        : { column: 'si.workLocationId', name: `COALESCE(wl.name, 'Unspecified')`, join: 'LEFT JOIN work_locations wl ON wl.id = si.workLocationId AND wl.companyId = si.companyId', label: 'workLocationName' };
      rows = await d1Query<Row>(
        `SELECT ${dimension.column} AS dimensionId, ${dimension.name} AS ${dimension.label},
                COUNT(*) AS issueCount,
                SUM(si.quantity) AS issuedQty,
                SUM(COALESCE(si.returnedQty, 0)) AS returnedQty,
                SUM(si.quantity - COALESCE(si.returnedQty, 0)) AS consumedQty
         FROM stock_issues si
         ${dimension.join}
         WHERE ${issueWhere}
         GROUP BY ${dimension.column}, ${dimension.name}
         ORDER BY consumedQty DESC`,
        issueParams
      );
      totals = {
        issueCount: rows.reduce((s, r) => s + num(r.issueCount), 0),
        issuedQty: rows.reduce((s, r) => s + num(r.issuedQty), 0),
        returnedQty: rows.reduce((s, r) => s + num(r.returnedQty), 0),
        consumedQty: rows.reduce((s, r) => s + num(r.consumedQty), 0),
      };
      note = `Consumed = issued - returned from stock issues grouped by ${type === 'department' ? 'department' : 'work location'}. Unclassified issues are shown as Unspecified. Mixed units are line sums.`;
      basis = { consumedQty: 'Stock issue quantity net of returns' };
    } else if (type === 'cost-centre') {
      const conditions: string[] = ['cc.companyId = ?'];
      const params: string[] = [companyId];
      if (projectId) { conditions.push('cc.projectId = ?'); params.push(projectId); }
      if (departmentId) { conditions.push('cc.departmentId = ?'); params.push(departmentId); }
      if (costCentreId) { conditions.push('cc.id = ?'); params.push(costCentreId); }

      rows = await d1Query<Row>(
        `SELECT cc.id AS costCentreId, cc.code, cc.name AS costCentreName,
                cc.projectId, pj.name AS projectName, cc.departmentId, dp.name AS departmentName,
                cc.budgetReference, COALESCE(cc.budgetAmount, 0) AS budgetAmount,
                COALESCE((SELECT SUM(poi.orderedQty * poi.rate)
                            FROM purchase_orders po JOIN purchase_order_items poi ON poi.poId = po.id
                           WHERE po.companyId = cc.companyId AND po.costCentreId = cc.id
                             AND po.status NOT IN ('DRAFT', 'SUBMITTED', 'CANCELLED', 'REJECTED')), 0) AS committedValue,
                COALESCE((SELECT SUM(gi.acceptedQty * gi.rate)
                            FROM grn_receipts gr JOIN grn_items gi ON gi.grnId = gr.id
                           WHERE gr.companyId = cc.companyId AND gr.costCentreId = cc.id
                             AND gr.status = 'POSTED'), 0) AS receivedValue,
                COALESCE((SELECT SUM(si.quantity - COALESCE(si.returnedQty, 0))
                            FROM stock_issues si
                           WHERE si.companyId = cc.companyId AND si.costCentreId = cc.id), 0) AS consumedQty
         FROM cost_centres cc
         LEFT JOIN projects pj ON pj.id = cc.projectId AND pj.companyId = cc.companyId
         LEFT JOIN departments dp ON dp.id = cc.departmentId AND dp.companyId = cc.companyId
         WHERE ${conditions.join(' AND ')}
         ORDER BY cc.name`,
        params
      );
      rows = rows.map((r) => {
        const budget = num(r.budgetAmount);
        const received = num(r.receivedValue);
        return {
          ...r,
          variance: round2(budget - received),
          utilizationPercent: budget > 0 ? round2((received / budget) * 100) : null,
        };
      });
      totals = {
        budgetAmount: round2(rows.reduce((s, r) => s + num(r.budgetAmount), 0)),
        committedValue: round2(rows.reduce((s, r) => s + num(r.committedValue), 0)),
        receivedValue: round2(rows.reduce((s, r) => s + num(r.receivedValue), 0)),
        consumedQty: rows.reduce((s, r) => s + num(r.consumedQty), 0),
        variance: round2(rows.reduce((s, r) => s + num(r.variance), 0)),
      };
      note = 'Budget is the cost centre master budget. Committed, received and consumed are separate states and are never added together. Payables are not attributable to a cost centre (no field on payables).';
      basis = {
        budgetAmount: 'Cost centre master budget',
        committedValue: 'Approved/issued PO line value (ordered qty x rate)',
        receivedValue: 'Posted GRN accepted value (accepted qty x rate)',
        consumedQty: 'Stock issue quantity net of returns',
        variance: 'Budget - received',
      };
    } else if (type === 'project-cost') {
      const conditions: string[] = ['pj.companyId = ?'];
      const params: string[] = [companyId];
      if (projectId) { conditions.push('pj.id = ?'); params.push(projectId); }

      rows = await d1Query<Row>(
        `SELECT pj.id AS projectId, pj.code, pj.name AS projectName, pj.status AS projectStatus,
                COALESCE(ccBudget.budgetValue, 0) AS budgetValue,
                COALESCE(po.committedValue, 0) AS committedValue,
                COALESCE(po.openCommitment, 0) AS openCommitment,
                COALESCE(grn.receivedValue, 0) AS receivedValue,
                COALESCE(si.consumedQty, 0) AS consumedQty,
                COALESCE(si.issueCount, 0) AS issueCount,
                COALESCE(pay.payableTotal, 0) AS payableTotal,
                COALESCE(pay.paidAmount, 0) AS paidAmount,
                COALESCE(pay.outstanding, 0) AS outstandingPayable
         FROM projects pj
         LEFT JOIN (SELECT projectId, SUM(COALESCE(budgetAmount, 0)) AS budgetValue
                      FROM cost_centres WHERE companyId = ? GROUP BY projectId) ccBudget ON ccBudget.projectId = pj.id
         LEFT JOIN (SELECT po.projectId,
                           SUM(poi.orderedQty * poi.rate) AS committedValue,
                           SUM(GREATEST(poi.orderedQty - COALESCE(poi.acceptedQty, 0), 0) * poi.rate) AS openCommitment
                      FROM purchase_orders po JOIN purchase_order_items poi ON poi.poId = po.id
                     WHERE po.companyId = ? AND po.status NOT IN ('DRAFT', 'SUBMITTED', 'CANCELLED', 'REJECTED')
                     GROUP BY po.projectId) po ON po.projectId = pj.id
         LEFT JOIN (SELECT gr.projectId, SUM(gi.acceptedQty * gi.rate) AS receivedValue
                      FROM grn_receipts gr JOIN grn_items gi ON gi.grnId = gr.id
                     WHERE gr.companyId = ? AND gr.status = 'POSTED'
                     GROUP BY gr.projectId) grn ON grn.projectId = pj.id
         LEFT JOIN (SELECT si.projectId,
                           SUM(si.quantity - COALESCE(si.returnedQty, 0)) AS consumedQty,
                           COUNT(*) AS issueCount
                      FROM stock_issues si WHERE si.companyId = ? GROUP BY si.projectId) si ON si.projectId = pj.id
         LEFT JOIN (SELECT projectId, SUM(netPayable) AS payableTotal, SUM(paidAmount) AS paidAmount, SUM(GREATEST(netPayable - paidAmount, 0)) AS outstanding
                      FROM payables WHERE companyId = ? AND COALESCE(cancelledFlag, 0) = 0
                     GROUP BY projectId) pay ON pay.projectId = pj.id
         WHERE ${conditions.join(' AND ')}
         ORDER BY pj.name`,
        [companyId, companyId, companyId, companyId, companyId, ...params]
      );
      totals = {
        budgetValue: round2(rows.reduce((s, r) => s + num(r.budgetValue), 0)),
        committedValue: round2(rows.reduce((s, r) => s + num(r.committedValue), 0)),
        openCommitment: round2(rows.reduce((s, r) => s + num(r.openCommitment), 0)),
        receivedValue: round2(rows.reduce((s, r) => s + num(r.receivedValue), 0)),
        consumedQty: rows.reduce((s, r) => s + num(r.consumedQty), 0),
        payableTotal: round2(rows.reduce((s, r) => s + num(r.payableTotal), 0)),
        paidAmount: round2(rows.reduce((s, r) => s + num(r.paidAmount), 0)),
        outstandingPayable: round2(rows.reduce((s, r) => s + num(r.outstandingPayable), 0)),
      };
      note = 'Each column is an independent measure of a different state - they are not summed into one "cost". Budget = cost centre budgets of the project. Consumed is a quantity (no costing engine yet).';
      basis = {
        budgetValue: 'Sum of cost centre budgets',
        committedValue: 'Approved/issued PO line value',
        openCommitment: 'Undelivered PO value ((ordered - accepted) x rate)',
        receivedValue: 'Posted GRN accepted value',
        consumedQty: 'Stock issue quantity net of returns',
        payableTotal: 'Booked payable net amount',
        paidAmount: 'Payments recorded on payables',
        outstandingPayable: 'Unpaid balance of open bills',
      };
    } else {
      return NextResponse.json({ error: 'Unknown report type' }, { status: 400 });
    }

    return NextResponse.json({ type, generatedAt: new Date().toISOString(), rows, totals, note, basis });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
