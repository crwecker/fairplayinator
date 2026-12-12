// Pure workload accounting. Every hour counts the same, so hours are the measure of
// workload for everyone. Unicorn cards (personal time) and expected cards (everyone's own
// personal responsibilities) are not workload; cards not in play (wild cards until
// activated) are excluded too. Allowance is tracked separately (potentialAllowance).

import type { Card } from '../data/types';
import type { AppState, CardState, Member } from '../repo/types';
import { effectivePay } from './pay';

export const UNOWNED = '__unowned__';

/** in_play null means the suit default: wild cards start out of play, all others in play. */
export function isInPlay(card: Card, state?: Pick<CardState, 'inPlay'> | null): boolean {
  if (state && state.inPlay !== null) return state.inPlay;
  return card.suit !== 'wild';
}

/** Cards that count toward workload totals. */
export function countsAsWork(card: Card, state?: Pick<CardState, 'inPlay'> | null): boolean {
  return card.suit !== 'unicorn' && !card.expected && isInPlay(card, state);
}

/** Cards that can be dealt to one owner (expected cards belong to everyone). */
export function isDealable(card: Card): boolean {
  return !card.expected;
}

export interface Ledger {
  /** Weekly hours keyed by member id, plus UNOWNED for work nobody holds (or no baseline recorded). */
  byMember: Record<string, number>;
  total: number;
}

function emptyLedger(memberIds: string[]): Ledger {
  const byMember: Record<string, number> = { [UNOWNED]: 0 };
  for (const id of memberIds) byMember[id] = 0;
  return { byMember, total: 0 };
}

function add(ledger: Ledger, key: string, hours: number) {
  ledger.byMember[key] = (ledger.byMember[key] ?? 0) + hours;
}

/**
 * Who does the work TODAY: sum of hoursPerWeek * percent / 100 over workload cards.
 * Cards with no baseline, or a baseline of "nobody", land in UNOWNED. Shares that don't
 * reach 100 (e.g. after a member was removed) put the remainder in UNOWNED too.
 */
export function baselineLedger(cards: Card[], state: AppState): Ledger {
  const ledger = emptyLedger(state.members.map((m) => m.id));
  for (const card of cards) {
    if (!countsAsWork(card, state.cardStates[card.id])) continue;
    const hours = card.hoursPerWeek;
    ledger.total += hours;
    const shares = state.baselines[card.id]?.shares ?? [];
    let assigned = 0;
    for (const s of shares) {
      add(ledger, s.memberId, (hours * s.percent) / 100);
      assigned += s.percent;
    }
    const rest = Math.max(0, 100 - assigned);
    if (rest > 0) add(ledger, UNOWNED, (hours * rest) / 100);
  }
  return ledger;
}

/** Who holds the work under the new deal: each owned card counts fully for its owner. */
export function ownershipLedger(cards: Card[], state: AppState): Ledger {
  const ledger = emptyLedger(state.members.map((m) => m.id));
  for (const card of cards) {
    const cs = state.cardStates[card.id];
    if (!countsAsWork(card, cs)) continue;
    ledger.total += card.hoursPerWeek;
    add(ledger, cs?.ownerId ?? UNOWNED, card.hoursPerWeek);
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

/** Weekly workload hours of a set of cards, counting only workload cards. */
export function sumHours(cards: Card[], state: AppState): number {
  let h = 0;
  for (const c of cards) if (countsAsWork(c, state.cardStates[c.id])) h += c.hoursPerWeek;
  return h;
}

export function isKid(member: Pick<Member, 'role'>): boolean {
  return member.role === 'teen' || member.role === 'child';
}

export interface AllowanceLine {
  card: Card;
  weekly: number;
}

export interface Allowance {
  /** Kids only: paid, in-play cards they own, with weekly pay. */
  byKid: Record<string, { total: number; lines: AllowanceLine[] }>;
  /** Paid cards currently held by adults (adults are not paid). */
  heldByAdults: AllowanceLine[];
  total: number;
}

/** Potential weekly allowance: pay for paid, in-play cards each teen/child owns. */
export function potentialAllowance(cards: Card[], state: AppState): Allowance {
  const byId = Object.fromEntries(state.members.map((m) => [m.id, m]));
  const out: Allowance = { byKid: {}, heldByAdults: [], total: 0 };
  for (const m of state.members) if (isKid(m)) out.byKid[m.id] = { total: 0, lines: [] };
  for (const card of cards) {
    const cs = state.cardStates[card.id];
    if (!cs?.ownerId || !isInPlay(card, cs)) continue;
    const { weekly } = effectivePay(card, cs);
    if (weekly <= 0) continue;
    const owner = byId[cs.ownerId];
    if (!owner) continue;
    if (isKid(owner)) {
      const k = out.byKid[owner.id];
      k.lines.push({ card, weekly });
      k.total += weekly;
      out.total += weekly;
    } else {
      out.heldByAdults.push({ card, weekly });
    }
  }
  return out;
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
