import {tenantHandler} from '@/lib/tenantHandler';
import { getDashboardData } from '@/lib/dashboard';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/rbac';

async function runGET(request: NextRequest) {
  try {
    // Company identity always comes from the verified session, never the client.
    const user = await getAuthUser(request);
    const data = await getDashboardData(user.companyId);
    return NextResponse.json(data);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    console.error('Dashboard data fetch error:', (error as Error)?.message);
    return NextResponse.json(
      { error: 'Failed to fetch dashboard data' },
      { status: 500 }
    );
  }
}

export const GET=tenantHandler(runGET)
