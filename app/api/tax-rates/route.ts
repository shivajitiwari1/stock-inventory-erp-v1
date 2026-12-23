import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';

/** Active GST slabs for the current company (configuration source for slab dropdowns). */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const rates = await d1Query<Record<string, unknown>>(
      `SELECT id, code, name, ratePercent, cgstPercent, sgstPercent, igstPercent, taxCategory, effectiveFrom, effectiveTo, status
         FROM tax_rates
        WHERE companyId = ? AND COALESCE(status, 'ACTIVE') = 'ACTIVE'
        ORDER BY ratePercent, name`,
      [user.companyId]
    );
    return NextResponse.json(rates);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export const GET = tenantHandler(runGET);
