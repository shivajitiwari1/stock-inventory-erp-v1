/**
 * Payment terms math: due dates and reminder schedules.
 *
 * The basis date is explicit (invoice, bill receipt, work certification or a
 * contractual date) - contractual/statutory deadlines are never silently reset.
 * Masters are snapshotted onto documents; this helper only computes from an
 * already-snapshotted term.
 */

export type DueDateBasis = 'INVOICE_DATE' | 'BILL_RECEIPT_DATE' | 'WORK_CERTIFICATION_DATE' | 'CONTRACTUAL_DATE';

export interface PaymentTermConfig {
  days?: number | string | null;
  graceDays?: number | string | null;
  dueDateBasis?: string | null;
  reminderDays?: string | null;
  advancePercent?: number | string | null;
  milestones?: string | null;
}

export interface BasisDates {
  invoiceDate?: string | null;
  billReceiptDate?: string | null;
  workCertificationDate?: string | null;
  contractualDate?: string | null;
}

const toDate = (value: string | null | undefined): Date | null => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, days: number) => new Date(d.getTime() + days * 86400000);

/** Picks the basis date from the configured basis, never guessing when it is missing. */
export function basisDateOf(term: PaymentTermConfig, dates: BasisDates): { basis: DueDateBasis; date: string | null; reason?: string } {
  const basis = (['INVOICE_DATE', 'BILL_RECEIPT_DATE', 'WORK_CERTIFICATION_DATE', 'CONTRACTUAL_DATE'].includes(String(term.dueDateBasis))
    ? String(term.dueDateBasis)
    : 'INVOICE_DATE') as DueDateBasis;
  const map: Record<DueDateBasis, string | null | undefined> = {
    INVOICE_DATE: dates.invoiceDate,
    BILL_RECEIPT_DATE: dates.billReceiptDate,
    WORK_CERTIFICATION_DATE: dates.workCertificationDate,
    CONTRACTUAL_DATE: dates.contractualDate,
  };
  const chosen = toDate(map[basis]);
  if (chosen) return { basis, date: isoDay(chosen) };
  // Fall back only to an earlier, documented basis - never to "today".
  const fallbackOrder: DueDateBasis[] = ['INVOICE_DATE', 'BILL_RECEIPT_DATE', 'WORK_CERTIFICATION_DATE', 'CONTRACTUAL_DATE'];
  for (const b of fallbackOrder) {
    const d = toDate(map[b]);
    if (d) return { basis: b, date: isoDay(d), reason: `${basis} unavailable, used ${b}` };
  }
  return { basis, date: null, reason: 'No basis date available' };
}

/** Due date = basis date + credit days (+ grace days). */
export function dueDateFor(term: PaymentTermConfig, basisDate: string): string {
  const base = toDate(basisDate);
  if (!base) throw new Error('Invalid basis date');
  const days = Number(term.days ?? 0);
  const grace = Number(term.graceDays ?? 0);
  if (!Number.isFinite(days) || days < 0 || !Number.isFinite(grace) || grace < 0) throw new Error('Invalid credit/grace days');
  return isoDay(addDays(base, days + grace));
}

export interface ReminderSlot {
  offsetDays: number;
  date: string;
  kind: 'BEFORE' | 'DUE' | 'OVERDUE';
}

/**
 * Reminder dates from the configured offsets (default 7,3,1,0 = before/on due date)
 * plus overdue reminders. Deduplicated.
 * @param overdueEveryDays cadence for overdue reminders (0 = single first overdue).
 * @param asOf compute overdue slots up to this day.
 */
export function reminderDates(dueDate: string, reminderDays = '7,3,1,0', overdueEveryDays = 0, asOf?: string): ReminderSlot[] {
  const due = toDate(dueDate);
  if (!due) throw new Error('Invalid due date');
  const offsets = [...new Set(String(reminderDays || '').split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n) && n >= 0))].sort((a, b) => b - a);
  const slots: ReminderSlot[] = offsets.map((offset) => ({
    offsetDays: offset,
    date: isoDay(addDays(due, -offset)),
    kind: offset === 0 ? 'DUE' : 'BEFORE',
  }));
  if (overdueEveryDays > 0 && asOf) {
    const end = toDate(asOf);
    if (end) {
      for (let d = 1; addDays(due, d) <= end && d <= 365; d += overdueEveryDays) {
        slots.push({ offsetDays: -d, date: isoDay(addDays(due, d)), kind: 'OVERDUE' });
      }
    }
  }
  return slots.sort((a, b) => a.date.localeCompare(b.date));
}

/** Payment status derives from due date + outstanding amount - never from reminders. */
export function paymentStatusFor(input: { dueDate?: string | null; outstanding: number | string; onHold?: boolean; cancelled?: boolean; asOf?: string }): 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | 'ON_HOLD' | 'CANCELLED' {
  if (input.cancelled) return 'CANCELLED';
  if (input.onHold) return 'ON_HOLD';
  const outstanding = Number(input.outstanding);
  if (!Number.isFinite(outstanding)) throw new Error('Invalid outstanding amount');
  if (outstanding <= 0) return 'PAID';
  const due = toDate(input.dueDate);
  const asOf = toDate(input.asOf ?? new Date().toISOString())!;
  if (due && due < new Date(asOf.toISOString().slice(0, 10))) return 'OVERDUE';
  return 'UNPAID';
}

/** Immutable snapshot for documents so later master edits never change obligations. */
export function paymentTermSnapshot(term: PaymentTermConfig & { id?: string; code?: string; name?: string }, basisDate: string) {
  const dueDate = dueDateFor(term, basisDate);
  return {
    paymentTermId: term.id ?? null,
    code: term.code ?? null,
    name: term.name ?? null,
    days: Number(term.days ?? 0),
    graceDays: Number(term.graceDays ?? 0),
    dueDateBasis: term.dueDateBasis ?? 'INVOICE_DATE',
    basisDate,
    dueDate,
    reminderDays: term.reminderDays ?? '7,3,1,0',
    advancePercent: term.advancePercent == null ? null : Number(term.advancePercent),
    milestones: term.milestones ?? null,
    capturedAt: new Date().toISOString(),
  };
}

/** Milestone/installment schedule parsing (JSON array of {label, percent, days}). */
export function milestoneSchedule(raw: string | null | undefined): { label: string; percent: number; days: number }[] {
  if (!raw) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error('Invalid milestone schedule JSON'); }
  if (!Array.isArray(parsed)) throw new Error('Milestone schedule must be an array');
  const rows = parsed.map((m) => ({ label: String((m as { label?: unknown })?.label ?? ''), percent: Number((m as { percent?: unknown })?.percent ?? 0), days: Number((m as { days?: unknown })?.days ?? 0) }));
  const total = rows.reduce((sum, m) => sum + m.percent, 0);
  if (rows.some((m) => m.percent < 0 || m.percent > 100) || Math.abs(total - 100) > 0.0001) {
    throw new Error('Milestone percentages must each be 0-100 and sum to 100');
  }
  return rows;
}
