/**
 * Payment reminder scheduling.
 *
 * Reminders are date-driven slots (default 7/3/1/0 days before due date) plus a
 * single OVERDUE reminder. Only the most recent unsent slot is sent (catch-up
 * never spams every missed slot), and the (payable, kind, dueDate) ledger makes
 * repeats impossible. A corrected due date re-evaluates from scratch because the
 * ledger key includes the due date.
 */

const addDays = (iso: string, days: number) => new Date(new Date(iso + 'T00:00:00Z').getTime() + days * 86400000).toISOString().slice(0, 10);

export interface ReminderSlot { kind: string; date: string }

export function reminderSlots(dueDate: string, reminderDays = '7,3,1,0'): ReminderSlot[] {
  const due = String(dueDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return [];
  const offsets = [...new Set(String(reminderDays || '').split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n) && n >= 0))].sort((a, b) => b - a);
  return offsets.map((offset) => ({ kind: offset === 0 ? 'DUE' : `D-${offset}`, date: addDays(due, -offset) }));
}

/** Latest unsent slot that is already due today, else one OVERDUE reminder, else null. */
export function nextReminder(input: { dueDate: string; today: string; reminderDays?: string; sentKinds: string[] }): ReminderSlot | null {
  const due = String(input.dueDate || '').slice(0, 10);
  const today = String(input.today || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return null;
  const sent = new Set(input.sentKinds);
  const slots = reminderSlots(due, input.reminderDays).filter((s) => s.date <= today);
  const latest = slots[slots.length - 1];
  if (today > due) {
    if (sent.has('OVERDUE')) return null;
    // Catch up the most recent due slot first, then one overdue reminder.
    if (latest && !sent.has(latest.kind)) return latest;
    return { kind: 'OVERDUE', date: today };
  }
  // Never go backwards: only the latest due slot may be sent.
  if (latest && !sent.has(latest.kind)) return latest;
  return null;
}

export const reminderLabel = (kind: string): string =>
  kind === 'DUE' ? 'due today' : kind === 'OVERDUE' ? 'overdue' : kind.startsWith('D-') ? `due in ${kind.slice(2)} day(s)` : kind;
