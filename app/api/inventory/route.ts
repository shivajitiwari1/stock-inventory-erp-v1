import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const searchParams = request.nextUrl.searchParams;
    const warehouseId = searchParams.get('warehouseId');
    const productId = searchParams.get('productId');

    const conditions: string[] = ['companyId = ?'];
    const params: (string | number)[] = [user.companyId];

    if (warehouseId) {
      conditions.push('warehouseId = ?');
      params.push(warehouseId);
    }

    if (productId) {
      conditions.push('productId = ?');
      params.push(productId);
    }

    const sql = `SELECT * FROM inventory WHERE ${conditions.join(' AND ')}`;

    const inventory = await d1Query(sql, params);

    return NextResponse.json(inventory);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// Inventory is a balance projection, not a stock-entry document. All writes
// must use the receipt, issue, transfer, reservation or adjustment engines.
async function runPOST() {
  return NextResponse.json({ error: 'Inventory balances are read-only. Use opening stock or Stock Adjustment.' }, { status: 405, headers: { Allow: 'GET' } });
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
