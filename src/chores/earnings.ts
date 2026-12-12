// Pure chore earnings math. Weeks run Monday to Sunday in local time.
import type { ChoreLog, ChorePayout } from './types';

function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Monday and Sunday (YYYY-MM-DD, local) of the week containing `today`. */
export function weekRange(today: Date = new Date()): { start: string; end: string } {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const offset = (d.getDay() + 6) % 7; // Monday = 0 ... Sunday = 6
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return { start: isoDate(monday), end: isoDate(sunday) };
}

export function todayIso(today: Date = new Date()): string {
  return isoDate(today);
}

export interface Earnings {
  /** Cents earned for chores done this week (paid or not). */
  thisWeekCents: number;
  /** Cents logged but not yet paid out. */
  unpaidCents: number;
  unpaidCount: number;
  /** All-time cents paid out. */
  paidCents: number;
  logCount: number;
}

export function earningsFor(memberId: string, logs: ChoreLog[], payouts: ChorePayout[], today: Date = new Date()): Earnings {
  const { start, end } = weekRange(today);
  const e: Earnings = { thisWeekCents: 0, unpaidCents: 0, unpaidCount: 0, paidCents: 0, logCount: 0 };
  for (const l of logs) {
    if (l.memberId !== memberId) continue;
    e.logCount++;
    if (l.doneOn >= start && l.doneOn <= end) e.thisWeekCents += l.priceCents;
    if (!l.payoutId) {
      e.unpaidCents += l.priceCents;
      e.unpaidCount++;
    }
  }
  for (const p of payouts) if (p.memberId === memberId) e.paidCents += p.amountCents;
  return e;
}
