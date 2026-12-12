import { describe, expect, it } from 'vitest';
import { choreTotals, weekEnd, weekRange } from './earnings';
import type { ChoreLog, ChorePayout } from './types';

const log = (id: string, memberId: string, doneOn: string, priceCents: number, payoutId: string | null = null): ChoreLog => ({
  id,
  choreId: 'c',
  memberId,
  doneOn,
  priceCents,
  note: '',
  loggedBy: memberId,
  createdAt: `${doneOn}T10:00:00.000Z`,
  payoutId,
});

describe('weekRange', () => {
  it('runs Monday to Sunday in local time', () => {
    // 2026-12-12 is a Saturday.
    expect(weekRange(new Date(2026, 11, 12, 9))).toEqual({ start: '2026-12-07', end: '2026-12-13' });
    // Sunday belongs to the week that started the previous Monday.
    expect(weekRange(new Date(2026, 11, 13, 23, 59))).toEqual({ start: '2026-12-07', end: '2026-12-13' });
    // Monday starts a new week.
    expect(weekRange(new Date(2026, 11, 14, 0, 1))).toEqual({ start: '2026-12-14', end: '2026-12-20' });
    // Across a month/year boundary.
    expect(weekRange(new Date(2027, 0, 1))).toEqual({ start: '2026-12-28', end: '2027-01-03' });
  });
});

describe('weekEnd', () => {
  it('adds six days across month boundaries', () => {
    expect(weekEnd('2026-12-28')).toBe('2027-01-03');
  });
});

describe('choreTotals', () => {
  const week = '2026-12-07';
  const payouts: ChorePayout[] = [{ id: 'p1', memberId: 'k', amountCents: 1500, paidBy: 'mom', paidAt: '2026-12-08T20:00:00.000Z', note: '' }];
  const logs = [
    log('a', 'k', '2026-12-06', 1000, 'p1'), // last Sunday, paid
    log('b', 'k', '2026-12-07', 500, 'p1'), // this Monday, paid
    log('c', 'k', '2026-12-12', 800), // today, unpaid
    log('d', 'k', '2026-12-14', 300), // next week (logged ahead), unpaid
    log('e', 'other', '2026-12-10', 9999),
  ];

  it('sums this week (paid or not), unpaid balance and payouts', () => {
    expect(choreTotals('k', logs, payouts, week)).toEqual({
      memberId: 'k',
      thisWeekCents: 500 + 800,
      unpaidCents: 800 + 300,
      unpaidCount: 2,
      paidCents: 1500,
      logCount: 4,
    });
  });

  it('is all zeros for someone with no logs', () => {
    expect(choreTotals('nobody', logs, payouts, week)).toEqual({ memberId: 'nobody', thisWeekCents: 0, unpaidCents: 0, unpaidCount: 0, paidCents: 0, logCount: 0 });
  });
});
