import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';

type RouteContext = { params: Promise<{ id: string }> };

const PREFIX_PATTERN = /^[A-Z0-9-]{0,10}$/;

/** Update a sequence's prefix and/or zero-padding width (never the number). */
async function runPUT(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'settings', 'edit');
    const { id } = await context.params;
    const body = await request.json();

    const prefix = typeof body.prefix === 'string' ? body.prefix.toUpperCase() : null;
    const width = body.width === undefined ? null : Number(body.width);

    if (prefix !== null && !PREFIX_PATTERN.test(prefix)) {
      return NextResponse.json({ error: 'prefix must be up to 10 chars of A-Z, 0-9 or -' }, { status: 400 });
    }
    if (width !== null && (!Number.isInteger(width) || width < 1 || width > 10)) {
      return NextResponse.json({ error: 'width must be an integer between 1 and 10' }, { status: 400 });
    }
    if (body.nextNumber !== undefined) {
      return NextResponse.json({ error: 'Sequence numbers cannot be edited (no reuse allowed)' }, { status: 400 });
    }

    const updated = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT * FROM document_sequences WHERE id = ? AND companyId = ? FOR UPDATE',
        [id, user.companyId]
      );
      const existing = rows[0];
      if (!existing) throw Object.assign(new Error('Not found'), { status: 404 });

      await conn.query(
        'UPDATE document_sequences SET prefix = ?, width = ? WHERE id = ? AND companyId = ?',
        [prefix ?? existing.prefix, width ?? existing.width, id, user.companyId]
      );

      // Audit in the same transaction.
      await conn.query(
        `INSERT INTO audit_logs (id, companyId, action, entityType, entityId, userId, userName, changes, timestamp, details)
         VALUES (?, ?, 'UPDATE', 'document_sequence', ?, ?, ?, ?, ?, ?)`,
        [
          `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          user.companyId,
          id,
          user.id,
          user.name,
          JSON.stringify({
            prefix: { from: existing.prefix, to: prefix ?? existing.prefix },
            width: { from: existing.width, to: width ?? existing.width },
          }),
          new Date().toISOString(),
          `${existing.docType} ${existing.fiscalYear} numbering configuration updated`,
        ]
      );

      const [after] = await conn.query<RowDataPacket[]>(
        'SELECT id, docType, fiscalYear, prefix, nextNumber, width, updatedAt FROM document_sequences WHERE id = ?',
        [id]
      );
      return after[0];
    });

    return NextResponse.json(updated);
  } catch (err) {
    return handleApiError(err);
  }
}

export const PUT=tenantHandler(runPUT)
