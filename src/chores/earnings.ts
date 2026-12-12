// Pure chore earnings math. Weeks run Monday to Sunday in local time. The server computes
// the same totals in fp_get_chores (over all logs); the mock uses choreTotals below.
import type { ChoreLog, ChorePayout, ChoreTotals } from './types';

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

/** Sunday for a Monday given as YYYY-MM-DD. */
export function weekEnd(weekStart: string): string {
  const [y, m, d] = weekStart.split('-').map(Number);
  return isoDate(new Date(y, m - 1, d + 6));
}

export function todayIso(today: Date = new Date()): string {
  return isoDate(today);
}

/** Totals for one member over all logs/payouts, for the week starting weekStart. */
export function choreTotals(memberId: string, logs: ChoreLog[], payouts: ChorePayout[], weekStart: string): ChoreTotals {
  const end = weekEnd(weekStart);
  const t: ChoreTotals = { memberId, thisWeekCents: 0, unpaidCents: 0, unpaidCount: 0, logCount: 0, paidCents: 0 };
  for (const l of logs) {
    if (l.memberId !== memberId) continue;
    t.logCount++;
    if (l.doneOn >= weekStart && l.doneOn <= end) t.thisWeekCents += l.priceCents;
    if (!l.payoutId) {
      t.unpaidCents += l.priceCents;
      t.unpaidCount++;
    }
  }
  for (const p of payouts) if (p.memberId === memberId) t.paidCents += p.amountCents;
  return t;
}
