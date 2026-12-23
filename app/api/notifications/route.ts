import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';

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

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    let baseQuery = `SELECT * FROM notifications WHERE companyId = ?`;
    let countQuery = `SELECT COUNT(*) as count FROM notifications WHERE companyId = ?`;
    const params: unknown[] = [user.companyId];

    const sp = request.nextUrl.searchParams;
    const targetType = String(sp.get('targetType') || ''); // 'user', 'role', 'all'
    const typeFilter = String(sp.get('type') || '');
    const readFilter = String(sp.get('read') || ''); // 'unread', 'read', 'acknowledged', 'dismissed'

    // Apply filters
    if (typeFilter) {
      baseQuery += ` AND type = ?`;
      countQuery += ` AND type = ?`;
      params.push(typeFilter);
    }

    const rows = await d1Query<NotificationRow>(`${baseQuery} ORDER BY createdAt DESC`, params);
    const notifications = (rows || []).map((n: NotificationRow) => ({
      ...n,
      dismissedBy: JSON.parse(n.dismissedBy ?? '[]'),
    }));

    // Current user's recipient status (drives the unread badge and read state).
    const myRecipients = await d1Query<{ notificationId: string; seenAt: string | null; readAt: string | null; acknowledgedAt: string | null; dismissedAt: string | null }>(
      'SELECT notificationId, seenAt, readAt, acknowledgedAt, dismissedAt FROM notification_recipients WHERE companyId = ? AND userId = ?',
      [user.companyId, user.id]
    );
    const mineByNotif = new Map(myRecipients.map((r) => [String(r.notificationId), r]));

    // Count recipients for each notification
    const notificationsWithCounts = await Promise.all(notifications.map(async (notif) => {
      let recipientCount = 0;
      let unreadCount = 0;
      let readCount = 0;
      let acknowledgedCount = 0;
      let dismissedCount = 0;

      if (notif.targetUserId === 'ALL' || notif.targetUserId === 'everyone') {
        // Count all active company users
        const userRows = await d1Query<{ n: number }>(`SELECT count(*) n FROM users WHERE companyId = ? AND status = 'ACTIVE'`, [user.companyId]);
        recipientCount = userRows[0]?.n || 0;

        // Count recipients status
        const [ref1] = await d1Query<{ n: number; deliveredAt: string | null }>(`SELECT count(*) n FROM notification_recipients WHERE notificationId = ? AND companyId = ? AND (dismissedAt IS NULL OR dismissedAt = '')`, [notif.id, user.companyId]);
        dismissedCount = ref1.n;

        // Get seen/read counts
        const [ref2] = await d1Query<{ n: number; seenAt: string | null }>(`SELECT count(*) n FROM notification_recipients WHERE notificationId = ? AND companyId = ? AND readAt IS NOT NULL AND dismissedAt IS NULL`, [notif.id, user.companyId]);
        readCount = ref2.n;

        const [ref3] = await d1Query<{ n: number; acknowledgedAt: string | null }>(`SELECT count(*) n FROM notification_recipients WHERE notificationId = ? AND companyId = ? AND acknowledgedAt IS NOT NULL AND dismissedAt IS NULL`, [notif.id, user.companyId]);
        acknowledgedCount = ref3.n;

        unreadCount = recipientCount - readCount;
      } else {
        // Specific user or role
        const [ref1] = await d1Query<{ n: number; deliveredAt: string | null }>(`SELECT count(*) n FROM notification_recipients WHERE notificationId = ? AND companyId = ? AND (dismissedAt IS NULL OR dismissedAt = '')`, [notif.id, user.companyId]);
        dismissedCount = ref1.n;

        const [ref2] = await d1Query<{ n: number; seenAt: string | null }>(`SELECT count(*) n FROM notification_recipients WHERE notificationId = ? AND companyId = ? AND readAt IS NOT NULL AND dismissedAt IS NULL`, [notif.id, user.companyId]);
        readCount = ref2.n;

        const [ref3] = await d1Query<{ n: number; acknowledgedAt: string | null }>(`SELECT count(*) n FROM notification_recipients WHERE notificationId = ? AND companyId = ? AND acknowledgedAt IS NOT NULL AND dismissedAt IS NULL`, [notif.id, user.companyId]);
        acknowledgedCount = ref3.n;

        unreadCount = 1 - readCount; // Either 0 or 1 for specific user
        recipientCount = 1;
      }

      const mine = mineByNotif.get(String(notif.id)) ?? null;
      const targetedToMe = notif.targetUserId === 'ALL' || notif.targetUserId === 'everyone' || notif.targetUserId === user.id || notif.targetUserId === user.role;
      const dismissedByMe = Array.isArray(notif.dismissedBy) && (notif.dismissedBy as string[]).includes(user.id);
      return {
        ...notif,
        recipientCount,
        unreadCount,
        readCount,
        acknowledgedCount,
        dismissedCount,
        myStatus: mine ? {
          seenAt: mine.seenAt,
          readAt: mine.readAt,
          acknowledgedAt: mine.acknowledgedAt,
          dismissedAt: mine.dismissedAt,
        } : null,
        unreadForMe: Boolean(notif.isActive) && targetedToMe && !dismissedByMe && !mine?.readAt && !mine?.dismissedAt,
      };
    }));

    return NextResponse.json(notificationsWithCounts);
  } catch (error) {
    console.error('Error fetching notifications:', error);
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const body = await request.json();

    // Validate required fields
    if (!body.title || !body.message || !body.type) {
      return NextResponse.json({ error: 'Title, message, and type are required' }, { status: 400 });
    }

    const id = `${Date.now()}${Math.random().toString(36).slice(2)}`;
    const createdAt = new Date().toISOString();
    const dismissedBy = JSON.stringify([]);

    // Determine target users based on targetType
    let userIds: string[] = [];
    let targetUserName = '';

    if (body.targetType === 'all') {
      // Everyone in the company
      const userRows = await d1Query<{id: string; name: string; role: string}>(`SELECT id, name, role FROM users WHERE companyId = ? AND status = 'ACTIVE'`, [user.companyId]);
      userIds = userRows.map((r: {id: string}) => r.id);
      targetUserName = 'Everyone';
    } else if (body.targetType === 'role') {
      // Users with specific role
      const roleUsers = await d1Query<{id: string; name: string; role: string}>(`SELECT id, name, role FROM users WHERE companyId = ? AND role = ? AND status = 'ACTIVE'`, [user.companyId, body.targetRole]);
      userIds = roleUsers.map((r: {id: string}) => r.id);
      targetUserName = body.targetRole;
    } else {
      // Specific user
      userIds = body.targetUserId ? [body.targetUserId] : [];
      targetUserName = body.targetUserName || '';
    }

    // Insert notification
    await d1Run(
      `INSERT INTO notifications (id, companyId, type, title, message, targetUserId, targetUserName, createdByName, dismissedBy, showBanner, requiresAcknowledgement, actionUrl, actionLabel, startAt, expiresAt, isActive, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        user.companyId,
        body.type,
        body.title,
        body.message,
        body.targetType === 'role' ? body.targetRole : (body.targetType === 'all' ? 'everyone' : body.targetUserId),
        targetUserName,
        user.name,
        dismissedBy,
        body.showBanner !== false, // default: true
        body.requiresAcknowledgement || false,
        body.actionUrl ?? null,
        body.actionLabel ?? null,
        body.startAt ?? null,
        body.expiresAt ?? null,
        true,
        createdAt,
      ]
    );

    // Insert recipients (one statement per row: the Postgres compat layer does
    // not expand multi-row `VALUES ?` arrays).
    for (const uid of userIds) {
      await d1Run(
        `INSERT INTO notification_recipients (id, companyId, notificationId, userId, deliveredAt, seenAt, readAt, acknowledgedAt, dismissedAt, createdAt)
         VALUES (?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, ?)`,
        [`${id}_${uid}`, user.companyId, id, uid, createdAt]
      );
    }

    const [row] = await d1Query<NotificationRow>('SELECT * FROM notifications WHERE id = ? AND companyId = ?', [id, user.companyId]);
    const notification = { ...row, dismissedBy: JSON.parse(row.dismissedBy ?? '[]') };

    return NextResponse.json({ 
      notification, 
      recipientCount: userIds.length,
      message: 'Notification sent successfully' 
    }, { status: 201 });
  } catch (error) {
    console.error('Error creating notification:', error);
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to create notification' }, { status: 500 });
  }
}

async function runPUT(request: NextRequest, context: { params: Promise<{ id?: string }> }) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const body = await request.json();

    const [existing] = await d1Query<NotificationRow>('SELECT * FROM notifications WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!existing) {
      return NextResponse.json({ error: 'Notification not found' }, { status: 404 });
    }

    // Update notification fields
    await d1Run(
      `UPDATE notifications SET title = ?, message = ?, type = ?, showBanner = ?, requiresAcknowledgement = ?, actionUrl = ?, actionLabel = ?, startAt = ?, expiresAt = ?, isActive = ? WHERE id = ? AND companyId = ?`,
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

    // Handle recipient status updates (mark as read, acknowledged, dismissed)
    if (body.action === 'markRead') {
      await d1Run(
        `UPDATE notification_recipients SET readAt = ? WHERE notificationId = ? AND companyId = ? AND userId = ?`,
        [new Date().toISOString(), id, user.companyId, user.id]
      );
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

    const [updated] = await d1Query<NotificationRow>('SELECT * FROM notifications WHERE id = ? AND companyId = ?', [id, user.companyId]);

    // Get recipient status for the current user
    const [recipient] = await d1Query<{ seenAt: string | null; readAt: string | null; acknowledgedAt: string | null; dismissedAt: string | null }>('SELECT * FROM notification_recipients WHERE notificationId = ? AND companyId = ? AND userId = ?', [id, user.companyId, user.id]);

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
    console.error('Error updating notification:', error);
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to update notification' }, { status: 500 });
  }
}

async function runDELETE(request: NextRequest, context: { params: Promise<{ id?: string }> }) {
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
    console.error('Error deleting notification:', error);
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to delete notification' }, { status: 500 });
  }
}

export const GET = tenantHandler(runGET);
export const POST = tenantHandler(runPOST);
export const PUT = tenantHandler(runPUT);
export const DELETE = tenantHandler(runDELETE);
