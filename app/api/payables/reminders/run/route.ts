import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser, handleApiError } from '@/lib/rbac';
import { outstandingOf } from '@/lib/accountsPayable';
import { nextReminder, reminderLabel } from '@/lib/paymentReminders';

/**
 * Materializes due payment reminders for the company and raises bell
 * notifications for the Company Admin. Idempotent: safe to call from a cron
 * or the Payables page as often as needed.
 */
async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const today = new Date().toISOString().slice(0, 10);

    const bills = await d1Query<Record<string, unknown>>(
      `SELECT p.id, p.partyName, p.dueDate, p.netPayable, p.paidAmount, p.paymentTermSnapshot, p.sourceNo
         FROM payables p
        WHERE p.companyId = ? AND p.dueDate IS NOT NULL AND p.cancelledFlag = 0
          AND p.approvalStatus = 'APPROVED'
          AND p.netPayable > p.paidAmount
        ORDER BY p.dueDate`,
      [user.companyId]
    );

    let created = 0;
    let skipped = 0;
    for (const bill of bills) {
      const dueDate = String(bill.dueDate).slice(0, 10);
      let reminderDays = '7,3,1,0';
      try {
        const snap = bill.paymentTermSnapshot ? JSON.parse(String(bill.paymentTermSnapshot)) : null;
        if (snap?.reminderDays) reminderDays = String(snap.reminderDays);
      } catch { /* default schedule */ }

      const sentRows = await d1Query<{ kind: string }>('SELECT kind FROM payment_reminders WHERE payableId = ? AND dueDate = ?', [String(bill.id), dueDate]);
      const next = nextReminder({ dueDate, today, reminderDays, sentKinds: sentRows.map((r) => r.kind) });
      if (!next) { skipped++; continue; }

      const reminderId = `rem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      try {
        await d1Run(
          `INSERT INTO payment_reminders (id, companyId, payableId, kind, dueDate, amount) VALUES (?, ?, ?, ?, ?, ?)`,
          [reminderId, user.companyId, String(bill.id), next.kind, dueDate, String(outstandingOf(bill as never))]
        );
      } catch (e) {
        const code = (e as { code?: string })?.code;
        if (code === '23505' || code === 'ER_DUP_ENTRY') { skipped++; continue; } // already sent by a concurrent run
        throw e;
      }

      // Bell notification for the Company Admin role.
      const notificationId = `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const outstanding = outstandingOf(bill as never);
      const title = next.kind === 'OVERDUE' ? `Payment overdue: ${String(bill.partyName)}` : `Payment ${reminderLabel(next.kind)}: ${String(bill.partyName)}`;
            const message = `Rs. ${outstanding} outstanding on bill ${String(bill.sourceNo || String(bill.id).slice(0, 12))} due ${dueDate}.`;
      const createdAt = new Date().toISOString();
      await d1Run(
        `INSERT INTO notifications (id, companyId, type, title, message, targetUserId, targetUserName, createdByName, dismissedBy, showBanner, requiresAcknowledgement, actionUrl, actionLabel, startAt, expiresAt, isActive, createdAt)
         VALUES (?, ?, 'warning', ?, ?, 'ADMIN', 'ADMIN', 'System', '[]', false, false, '/payables', 'Open Payables', NULL, NULL, true, ?)`,
        [notificationId, user.companyId, title, message, createdAt]
      );
      const admins = await d1Query<{ id: string }>(`SELECT id FROM users WHERE companyId = ? AND role = 'ADMIN' AND status = 'ACTIVE'`, [user.companyId]);
      for (const admin of admins) {
        await d1Run(
          `INSERT INTO notification_recipients (id, companyId, notificationId, userId, deliveredAt, seenAt, readAt, acknowledgedAt, dismissedAt, createdAt)
           VALUES (?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, ?)`,
          [`${notificationId}_${admin.id}`, user.companyId, notificationId, admin.id, createdAt]
        );
      }
      await d1Run('UPDATE payment_reminders SET sentAt = ?, notificationId = ? WHERE id = ?', [createdAt, notificationId, reminderId]);
      created++;
    }

    return NextResponse.json({ ok: true, created, checked: bills.length, skipped });
  } catch (error) {
    return handleApiError(error);
  }
}

export const POST=tenantHandler(runPOST)
