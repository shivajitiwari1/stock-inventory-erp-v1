import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, handleApiError } from '@/lib/rbac';
import { buildPaymentReport, buildContractorRegister, buildGstSummary, buildLabourCost } from '@/lib/paymentReports';

const TYPES = ['aging', 'outstanding', 'upcoming', 'contractor', 'gst-summary', 'labour'];

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const sp = request.nextUrl.searchParams;
    const type = TYPES.includes(String(sp.get('type'))) ? String(sp.get('type')) : 'aging';
    const filters = {
      asOf: sp.get('asOf') ?? undefined,
      from: sp.get('from') ?? undefined,
      projectId: sp.get('projectId') ?? undefined,
      party: sp.get('party') ?? undefined,
      partyType: sp.get('partyType') ?? undefined,
    };
    if (type === 'contractor') {
      const rows = await buildContractorRegister(user.companyId, filters);
      return NextResponse.json({ type, asOf: filters.asOf ?? new Date().toISOString().slice(0, 10), rows });
    }
    if (type === 'gst-summary') {
      const report = await buildGstSummary(user.companyId, filters);
      return NextResponse.json({ type, ...report });
    }
    if (type === 'labour') {
      const rows = await buildLabourCost(user.companyId, filters);
      return NextResponse.json({ type, asOf: filters.asOf ?? new Date().toISOString().slice(0, 10), rows });
    }
    const report = await buildPaymentReport(user.companyId, type, filters);
    return NextResponse.json({ type, ...report });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET=tenantHandler(runGET)
