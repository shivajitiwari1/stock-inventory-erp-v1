import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';

interface NotificationRow { dismissedBy: string | null; [key: string]: unknown }

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const rows = await d1Query<NotificationRow>('SELECT * FROM notifications WHERE companyId = ? ORDER BY createdAt DESC', [user.companyId]);
    const notifications = rows.map((n) => ({
      ...n,
      dismissedBy: JSON.parse(n.dismissedBy ?? '[]'),
    }));
    return NextResponse.json(notifications);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    const id = `${Date.now()}${Math.random().toString(36).slice(2)}`;
    const createdAt = new Date().toISOString();
    const dismissedBy = JSON.stringify([]);

    await d1Run(
      `INSERT INTO notifications (id, companyId, type, title, message, targetUserId, targetUserName, createdByName, dismissedBy, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        user.companyId,
        body.type ?? 'info',
        body.title,
        body.message,
        body.targetUserId ?? null,
        body.targetUserName ?? null,
        body.createdByName ?? user.name,
        dismissedBy,
        createdAt,
      ]
    );

    const [row] = await d1Query<NotificationRow>('SELECT * FROM notifications WHERE id = ? AND companyId = ?', [id, user.companyId]);
    const notification = { ...row, dismissedBy: JSON.parse(row.dismissedBy ?? '[]') };
    return NextResponse.json(notification, { status: 201 });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to create notification' }, { status: 500 });
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
