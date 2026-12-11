// Pure workload accounting. Every hour counts the same, so hours are the main measure; dollars
// (rough cost to hire out) are secondary. Unicorn cards are personal time, not workload,
// and cards that are not in play (wild cards until activated) are excluded.

import type { Card } from '../data/types';
import type { AppState, CardState } from '../repo/types';

export const UNOWNED = '__unowned__';

/** in_play null means the suit default: wild cards start out of play, all others in play. */
export function isInPlay(card: Card, state?: Pick<CardState, 'inPlay'> | null): boolean {
  if (state && state.inPlay !== null) return state.inPlay;
  return card.suit !== 'wild';
}

/** Cards that count toward workload totals. */
export function countsAsWork(card: Card, state?: Pick<CardState, 'inPlay'> | null): boolean {
  return card.suit !== 'unicorn' && isInPlay(card, state);
}

export interface Totals {
  hours: number;
  dollars: number;
}

export interface Ledger {
  /** Keyed by member id, plus UNOWNED for work nobody holds (or no baseline recorded). */
  byMember: Record<string, Totals>;
  total: Totals;
}

function emptyLedger(memberIds: string[]): Ledger {
  const byMember: Record<string, Totals> = { [UNOWNED]: { hours: 0, dollars: 0 } };
  for (const id of memberIds) byMember[id] = { hours: 0, dollars: 0 };
  return { byMember, total: { hours: 0, dollars: 0 } };
}

function add(ledger: Ledger, key: string, hours: number, dollars: number) {
  const slot = (ledger.byMember[key] ??= { hours: 0, dollars: 0 });
  slot.hours += hours;
  slot.dollars += dollars;
}

/**
 * Who does the work TODAY: sum of hoursPerWeek * percent / 100 over in-play, non-unicorn
 * cards. Cards with no baseline, or a baseline of "nobody", land in UNOWNED. Shares that
 * don't reach 100 (e.g. after a member was removed) put the remainder in UNOWNED too.
 */
export function baselineLedger(cards: Card[], state: AppState): Ledger {
  const ledger = emptyLedger(state.members.map((m) => m.id));
  for (const card of cards) {
    if (!countsAsWork(card, state.cardStates[card.id])) continue;
    const hours = card.hoursPerWeek;
    const dollars = card.hireOutPerWeek ?? 0;
    ledger.total.hours += hours;
    ledger.total.dollars += dollars;
    const shares = state.baselines[card.id]?.shares ?? [];
    let assigned = 0;
    for (const s of shares) {
      add(ledger, s.memberId, (hours * s.percent) / 100, (dollars * s.percent) / 100);
      assigned += s.percent;
    }
    const rest = Math.max(0, 100 - assigned);
    if (rest > 0) add(ledger, UNOWNED, (hours * rest) / 100, (dollars * rest) / 100);
  }
  return ledger;
}

/** Who holds the work under the new deal: each owned card counts fully for its owner. */
export function ownershipLedger(cards: Card[], state: AppState): Ledger {
  const ledger = emptyLedger(state.members.map((m) => m.id));
  for (const card of cards) {
    const cs = state.cardStates[card.id];
    if (!countsAsWork(card, cs)) continue;
    const hours = card.hoursPerWeek;
    const dollars = card.hireOutPerWeek ?? 0;
    ledger.total.hours += hours;
    ledger.total.dollars += dollars;
    add(ledger, cs?.ownerId ?? UNOWNED, hours, dollars);
  }
  return ledger;
}

/** Share of the total, 0..100. */
export function sharePercent(part: number, total: number): number {
  return total > 0 ? (part / total) * 100 : 0;
}

/** Cards a member owns (any suit, in play or not), for "your hand". */
export function handOf(cards: Card[], state: AppState, memberId: string): Card[] {
  return cards.filter((c) => state.cardStates[c.id]?.ownerId === memberId);
}

/** Hours/$ of a set of cards, counting only workload cards. */
export function sumWork(cards: Card[], state: AppState): Totals {
  const t = { hours: 0, dollars: 0 };
  for (const c of cards) {
    if (!countsAsWork(c, state.cardStates[c.id])) continue;
    t.hours += c.hoursPerWeek;
    t.dollars += c.hireOutPerWeek ?? 0;
  }
  return t;
}

/** Unicorn space: which unicorn cards each member holds. */
export function unicornHoldings(cards: Card[], state: AppState): Record<string, Card[]> {
  const out: Record<string, Card[]> = {};
  for (const m of state.members) out[m.id] = [];
  for (const c of cards) {
    if (c.suit !== 'unicorn') continue;
    const owner = state.cardStates[c.id]?.ownerId;
    if (owner && out[owner]) out[owner].push(c);
  }
  return out;
}
