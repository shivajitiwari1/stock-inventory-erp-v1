import { PoolConnection, RowDataPacket } from '@/lib/sql-types';
import crypto from 'crypto';

/**
 * Reusable maker–checker approval engine.
 * All functions must run inside an existing transaction.
 */

export class ApprovalError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function newId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

export interface ApprovalStepInput {
  requiredRole: string;
}

/** Steps from the company's configured policy; falls back to a single ADMIN step. */
export async function getApprovalSteps(
  conn: PoolConnection,
  companyId: string,
  docType: string
): Promise<ApprovalStepInput[]> {
  const [rows] = await conn.query<RowDataPacket[]>(
    'SELECT requiredRole FROM approval_policies WHERE companyId = ? AND docType = ? AND enabled = 1 ORDER BY stepNo',
    [companyId, docType]
  );
  return rows.length
    ? rows.map((r) => ({ requiredRole: String(r.requiredRole) }))
    : [{ requiredRole: 'ADMIN' }];
}

export async function submitForApproval(
  conn: PoolConnection,
  opts: {
    companyId: string;
    docType: string;
    docId: string;
    requestedBy: string;
    requestedByName?: string;
    snapshot?: unknown;
    steps: ApprovalStepInput[];
  }
): Promise<{ requestId: string }> {
  if (!opts.steps.length) throw new ApprovalError(400, 'At least one approval step is required');

  const [existing] = await conn.query<RowDataPacket[]>(
    `SELECT id FROM approval_requests WHERE docType = ? AND docId = ? AND status = 'PENDING' FOR UPDATE`,
    [opts.docType, opts.docId]
  );
  if (existing.length) throw new ApprovalError(409, 'Document already has a pending approval');

  const requestId = newId('apv');
  await conn.query(
    `INSERT INTO approval_requests (id, companyId, docType, docId, status, currentStep, requestedBy, requestedByName, snapshotJson)
     VALUES (?, ?, ?, ?, 'PENDING', 1, ?, ?, ?)`,
    [requestId, opts.companyId, opts.docType, opts.docId, opts.requestedBy,
     opts.requestedByName ?? null, opts.snapshot === undefined ? null : JSON.stringify(opts.snapshot)]
  );

  let stepNo = 1;
  for (const step of opts.steps) {
    await conn.query(
      `INSERT INTO approval_steps (id, requestId, stepNo, requiredRole) VALUES (?, ?, ?, ?)`,
      [newId('apvs'), requestId, stepNo++, step.requiredRole]
    );
  }

  return { requestId };
}

export async function decideApproval(
  conn: PoolConnection,
  opts: {
    requestId: string;
    approverId: string;
    approverName?: string;
    approverRole: string;
    decision: 'APPROVED' | 'REJECTED';
    comment?: string;
  }
): Promise<{ status: string; currentStep: number }> {
  const [requests] = await conn.query<RowDataPacket[]>(
    'SELECT id, status, currentStep, requestedBy FROM approval_requests WHERE id = ? FOR UPDATE',
    [opts.requestId]
  );
  const request = requests[0];
  if (!request) throw new ApprovalError(404, 'Approval request not found');
  if (request.status !== 'PENDING') throw new ApprovalError(409, 'Approval request already decided');
  if (request.requestedBy === opts.approverId) {
    throw new ApprovalError(403, 'Self-approval is not allowed');
  }

  const [steps] = await conn.query<RowDataPacket[]>(
    'SELECT id, stepNo, requiredRole, decision FROM approval_steps WHERE requestId = ? AND stepNo = ? FOR UPDATE',
    [opts.requestId, request.currentStep]
  );
  const step = steps[0];
  if (!step) throw new ApprovalError(409, 'Approval step not found');
  if (step.decision) throw new ApprovalError(409, 'Step already decided');

  const roleOk =
    opts.approverRole === 'ADMIN' ||
    opts.approverRole === step.requiredRole;
  if (!roleOk) throw new ApprovalError(403, 'Your role cannot approve this step');

  await conn.query(
    `UPDATE approval_steps SET approverId = ?, approverName = ?, decision = ?, comment = ?, decidedAt = NOW()
     WHERE id = ? AND decision IS NULL`,
    [opts.approverId, opts.approverName ?? null, opts.decision, opts.comment ?? null, step.id]
  );

  if (opts.decision === 'REJECTED') {
    await conn.query(
      `UPDATE approval_requests SET status = 'REJECTED', decidedAt = NOW() WHERE id = ?`,
      [opts.requestId]
    );
    return { status: 'REJECTED', currentStep: request.currentStep };
  }

  const [remaining] = await conn.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS cnt FROM approval_steps WHERE requestId = ? AND decision IS NULL`,
    [opts.requestId]
  );
  if (Number(remaining[0].cnt) === 0) {
    await conn.query(
      `UPDATE approval_requests SET status = 'APPROVED', decidedAt = NOW() WHERE id = ?`,
      [opts.requestId]
    );
    return { status: 'APPROVED', currentStep: request.currentStep };
  }

  const nextStep = request.currentStep + 1;
  await conn.query('UPDATE approval_requests SET currentStep = ? WHERE id = ?', [nextStep, opts.requestId]);
  return { status: 'PENDING', currentStep: nextStep };
}
