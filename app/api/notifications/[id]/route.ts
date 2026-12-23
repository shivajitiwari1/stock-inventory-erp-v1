import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';

type RouteContext = { params: Promise<{ id: string }> };

interface NotificationRow {
  id: string;
  companyId: string;
  type: string;
  title: string;
  message: string;
  targetUserId: string | null;
  targetUserName: string | null;
  createdByName: string | null;
  dismissedBy: string | null;
  showBanner: boolean;
  requiresAcknowledgement: boolean;
  actionUrl: string | null;
  actionLabel: string | null;
  startAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

interface RecipientRow {
  id: string;
  userId: string;
  seenAt: string | null;
  readAt: string | null;
  acknowledgedAt: string | null;
  dismissedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
}

function errorResponse(error: unknown) {
  const status = (error as { status?: number })?.status;
  if (status) return NextResponse.json({ error: (error as Error).message }, { status });
  return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
}

async function runPUT(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const body = await request.json();

    const [existing] = await d1Query<NotificationRow>('SELECT * FROM notifications WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!existing) {
      return NextResponse.json({ error: 'Notification not found' }, { status: 404 });
    }

    // Update notification content
    if (body.edit) {
      await d1Run(
        'UPDATE notifications SET title = ?, message = ?, type = ?, showBanner = ?, requiresAcknowledgement = ?, actionUrl = ?, actionLabel = ?, startAt = ?, expiresAt = ?, isActive = ? WHERE id = ? AND companyId = ?',
        [
          body.title ?? existing.title,
          body.message ?? existing.message,
          body.type ?? existing.type,
          body.showBanner ?? existing.showBanner,
          body.requiresAcknowledgement ?? existing.requiresAcknowledgement,
          body.actionUrl ?? existing.actionUrl,
          body.actionLabel ?? existing.actionLabel,
          body.startAt ?? existing.startAt,
          body.expiresAt ?? existing.expiresAt,
          body.isActive ?? existing.isActive,
          id,
          user.companyId,
        ]
      );
    } else {
      // Handle recipient status updates
      if (body.action === 'markRead') {
        const [rec] = await d1Query<{ id: string }>(
          'SELECT id FROM notification_recipients WHERE notificationId = ? AND companyId = ? AND userId = ?',
          [id, user.companyId, user.id]
        );
        if (rec) {
          await d1Run(
            `UPDATE notification_recipients SET readAt = ? WHERE notificationId = ? AND companyId = ? AND userId = ?`,
            [new Date().toISOString(), id, user.companyId, user.id]
          );
        } else {
          // Legacy notification without a recipient row: create one already read.
          const now = new Date().toISOString();
          await d1Run(
            `INSERT INTO notification_recipients (id, companyId, notificationId, userId, deliveredAt, seenAt, readAt, acknowledgedAt, dismissedAt, createdAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)`,
            [`${id}_${user.id}`, user.companyId, id, user.id, now, now, now, now]
          );
        }
      } else if (body.action === 'markAcknowledged') {
        await d1Run(
          `UPDATE notification_recipients SET acknowledgedAt = ? WHERE notificationId = ? AND companyId = ? AND userId = ?`,
          [new Date().toISOString(), id, user.companyId, user.id]
        );
      } else if (body.action === 'dismiss') {
        await d1Run(
          `UPDATE notification_recipients SET dismissedAt = ? WHERE notificationId = ? AND companyId = ? AND userId = ?`,
          [new Date().toISOString(), id, user.companyId, user.id]
        );
      } else if (body.action === 'dismissAll') {
        await d1Run(
          `UPDATE notification_recipients SET dismissedAt = ? WHERE notificationId = ? AND companyId = ?`,
          [new Date().toISOString(), id, user.companyId]
        );
      }
    }

    const [updated] = await d1Query<NotificationRow>('SELECT * FROM notifications WHERE id = ? AND companyId = ?', [id, user.companyId]);

    // Get recipient status for the current user
    const [recipient] = await d1Query<RecipientRow>('SELECT * FROM notification_recipients WHERE notificationId = ? AND companyId = ? AND userId = ?', [id, user.companyId, user.id]);

    return NextResponse.json({ 
      ...updated, 
      recipientStatus: recipient ? {
        seenAt: recipient.seenAt,
        readAt: recipient.readAt,
        acknowledgedAt: recipient.acknowledgedAt,
        dismissedAt: recipient.dismissedAt,
      } : null,
      dismissedBy: JSON.parse(updated.dismissedBy ?? '[]')
    });
  } catch (error) {
    return errorResponse(error);
  }
}

async function runDELETE(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const [existing] = await d1Query('SELECT id FROM notifications WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!existing) {
      return NextResponse.json({ error: 'Notification not found' }, { status: 404 });
    }

    await d1Run('DELETE FROM notifications WHERE id = ? AND companyId = ?', [id, user.companyId]);
    await d1Run('DELETE FROM notification_recipients WHERE notificationId = ?', [id]);

    return NextResponse.json({ message: 'Deleted successfully' });
  } catch (error) {
    return errorResponse(error);
  }
}

export const PUT = tenantHandler(runPUT);
export const DELETE = tenantHandler(runDELETE);
