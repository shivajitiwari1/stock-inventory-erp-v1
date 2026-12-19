import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';

type RouteContext = { params: Promise<{ id: string }> };

interface NotificationRow { id: string; title: string; message: string; type: string; dismissedBy: string | null; [key: string]: unknown }

function errorResponse(error: unknown) {
  const status = (error as { status?: number })?.status;
  if (status) return NextResponse.json({ error: (error as Error).message }, { status });
  return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
}

// PUT - dismiss a notification (as the session user) OR edit its content
async function runPUT(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const body = await request.json();

    const [existing] = await d1Query<NotificationRow>('SELECT * FROM notifications WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!existing) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    if (body.edit) {
      await d1Run(
        'UPDATE notifications SET title = ?, message = ?, type = ? WHERE id = ? AND companyId = ?',
        [body.title ?? existing.title, body.message ?? existing.message, body.type ?? existing.type, id, user.companyId]
      );
    } else {
      // Dismiss for the authenticated user only - never a client-supplied id.
      const dismissedBy: string[] = JSON.parse(existing.dismissedBy ?? '[]');
      if (!dismissedBy.includes(user.id)) dismissedBy.push(user.id);
      await d1Run('UPDATE notifications SET dismissedBy = ? WHERE id = ? AND companyId = ?', [JSON.stringify(dismissedBy), id, user.companyId]);
    }

    const [updated] = await d1Query<NotificationRow>('SELECT * FROM notifications WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json({ ...updated, dismissedBy: JSON.parse(updated.dismissedBy ?? '[]') });
  } catch (error) {
    return errorResponse(error);
  }
}

// DELETE - admin removes notification entirely
async function runDELETE(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const [existing] = await d1Query('SELECT id FROM notifications WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!existing) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    await d1Run('DELETE FROM notifications WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json({ message: 'Deleted successfully' });
  } catch (error) {
    return errorResponse(error);
  }
}

export const PUT=tenantHandler(runPUT)
export const DELETE=tenantHandler(runDELETE)
