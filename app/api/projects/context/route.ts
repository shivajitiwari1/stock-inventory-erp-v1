import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query } from '@/lib/d1';
import { getAuthUser, handleApiError } from '@/lib/rbac';
import { context as tenantContext } from '@/lib/controlDb';

const PENDING_STATUSES = ['REQUESTED', 'UNDER_REVIEW', 'QUOTATION_SENT', 'AWAITING_CUSTOMER_ACCEPTANCE', 'AWAITING_PAYMENT', 'PAYMENT_VERIFIED', 'APPROVED', 'PROVISIONING'];

/**
 * Company project context for the workspace selector.
 * - Returns the company's projects plus subscription limits.
 * - The registration project is provisioned during company onboarding; there
 *   is no implicit fallback project.
 * Read-only for the client: limits are computed server-side from the plan terms.
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const terms = tenantContext().terms;

    const projects = await d1Query<RowDataPacket>(
      `SELECT id, code, name, status, isDefault, projectType, managerName, startDate, endDate, suspendedAt,
              siteAddress, city, state
       FROM projects WHERE companyId = ? ORDER BY isDefault DESC, name`,
      [user.companyId]
    ).catch(() => [] as RowDataPacket[]);

    const authorized = Math.max(1, Number(terms?.projectLimit ?? 1));
    const active = projects.filter((p) => p.status === 'ACTIVE').length;
    const [pending] = await d1Query<{ n: number }>(
      `SELECT COUNT(*) AS n FROM project_requests WHERE companyId = ? AND status IN (${PENDING_STATUSES.map(() => '?').join(',')})`,
      [user.companyId, ...PENDING_STATUSES]
    ).catch(() => [{ n: 0 }]);

    return NextResponse.json({
      projects,
      limits: {
        included: 1,
        authorized,
        purchased: Math.max(0, authorized - 1),
        active,
        pendingRequests: Number(pending?.n ?? 0),
        canCreateDirectly: active < authorized,
      },
      currentProjectId: null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET = tenantHandler(runGET);
