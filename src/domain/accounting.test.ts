import { describe, expect, it } from 'vitest';
import type { Card, CardPay } from '../data/types';
import type { AppState, CardState } from '../repo/types';
import {
  baselineLedger,
  isInPlay,
  ownershipLedger,
  potentialAllowance,
  sharePercent,
  sumHours,
  UNOWNED,
  unicornHoldings,
} from './accounting';
import { effectivePay, payLabel } from './pay';

function card(id: string, suit: Card['suit'], hoursPerWeek: number, extra: Partial<Card> = {}): Card {
  return {
    id,
    name: id,
    suit,
    summary: 's',
    hoursPerWeek,
    frequency: 'weekly',
    dailyGrind: false,
    conception: 'c',
    planning: 'p',
    execution: 'e',
    mscExamples: ['m'],
    implementation: [],
    minOwnerAge: 11,
    ...extra,
  };
}

const weekly = (amount: number): CardPay => ({ amount, per: 'week' });

const cards: Card[] = [
  card('dishes', 'home', 10, { pay: weekly(10) }),
  card('rides', 'out', 4), // unpaid
  card('mowing', 'home', 2, { pay: { amount: 15, per: 'time', timesPerWeek: 0.6 } }),
  card('wild-move', 'wild', 20), // out of play by default
  card('painting', 'unicorn', 3), // never workload
  card('own-room', 'home', 1, { expected: true }), // never workload
];

function state(partial: Partial<AppState> = {}): AppState {
  return {
    members: [
      { id: 'a', name: 'A', role: 'parent', birthYear: null, slot: 'p1', color: '#000000', createdAt: '' },
      { id: 'b', name: 'B', role: 'parent', birthYear: null, slot: 'p2', color: '#000000', createdAt: '' },
      { id: 'k', name: 'K', role: 'teen', birthYear: 2010, slot: 't1', color: '#000000', createdAt: '' },
    ],
    cardStates: {},
    baselines: {},
    events: [],
    checkIns: [],
    ...partial,
  };
}

const cs = (cardId: string, ownerId: string | null, inPlay: boolean | null = null, payCents: number | null = null): CardState => ({
  cardId,
  ownerId,
  ownedSince: null,
  inPlay,
  agreedMsc: '',
  notes: '',
  payCents,
  updatedAt: '',
  updatedBy: null,
});

const share = (memberId: string, percent: number) => ({ memberId, percent });

describe('isInPlay', () => {
  it('defaults wild cards out of play and others in play', () => {
    expect(isInPlay(cards[0])).toBe(true);
    expect(isInPlay(cards[3])).toBe(false);
    expect(isInPlay(cards[3], { inPlay: true })).toBe(true);
    expect(isInPlay(cards[0], { inPlay: false })).toBe(false);
  });
});

describe('baselineLedger', () => {
  it('splits hours by percent over workload cards only', () => {
    const s = state({
      baselines: {
        dishes: { cardId: 'dishes', isPlaceholder: false, shares: [share('a', 70), share('b', 30)], updatedAt: '' },
        rides: { cardId: 'rides', isPlaceholder: true, shares: [share('b', 100)], updatedAt: '' },
        mowing: { cardId: 'mowing', isPlaceholder: true, shares: [share('k', 100)], updatedAt: '' },
        'wild-move': { cardId: 'wild-move', isPlaceholder: true, shares: [share('a', 100)], updatedAt: '' },
        painting: { cardId: 'painting', isPlaceholder: true, shares: [share('a', 100)], updatedAt: '' },
        'own-room': { cardId: 'own-room', isPlaceholder: true, shares: [share('a', 100)], updatedAt: '' },
      },
    });
    const l = baselineLedger(cards, s);
    expect(l.byMember.a).toBe(7);
    expect(l.byMember.b).toBe(3 + 4);
    expect(l.byMember.k).toBe(2);
    expect(l.byMember[UNOWNED]).toBe(0);
    expect(l.total).toBe(16);
  });

  it('puts unrecorded, nobody and leftover percent in the unowned bucket', () => {
    const s = state({ baselines: { dishes: { cardId: 'dishes', isPlaceholder: false, shares: [share('a', 60)], updatedAt: '' } } });
    const l = baselineLedger(cards, s);
    expect(l.byMember.a).toBeCloseTo(6);
    expect(l.byMember[UNOWNED]).toBeCloseTo(4 + 4 + 2);
  });

  it('counts an activated wild card', () => {
    const s = state({
      cardStates: { 'wild-move': cs('wild-move', null, true) },
      baselines: { 'wild-move': { cardId: 'wild-move', isPlaceholder: false, shares: [share('b', 100)], updatedAt: '' } },
    });
    expect(baselineLedger(cards, s).byMember.b).toBe(20);
  });
});

describe('ownershipLedger', () => {
  it('gives owners whole cards and leaves the rest unowned', () => {
    const s = state({ cardStates: { dishes: cs('dishes', 'b'), painting: cs('painting', 'a'), 'wild-move': cs('wild-move', 'a') } });
    const l = ownershipLedger(cards, s);
    expect(l.byMember.b).toBe(10);
    expect(l.byMember.a).toBe(0);
    expect(l.byMember[UNOWNED]).toBe(6);
    expect(l.total).toBe(16);
  });

  it('excludes cards marked out of play', () => {
    const s = state({ cardStates: { dishes: cs('dishes', 'a', false) } });
    expect(ownershipLedger(cards, s).total).toBe(6);
  });
});

describe('pay', () => {
  it('labels weekly and per-time pay', () => {
    expect(payLabel(cards[0])).toBe('$10/week');
    expect(payLabel(cards[2])).toBe('$15 per time (~$9/week)');
    expect(payLabel(cards[1])).toBe('');
  });
  it('applies parent overrides: null default, 0 unpaid, cents otherwise; expected never paid', () => {
    expect(effectivePay(cards[0], cs('dishes', null)).weekly).toBe(10);
    expect(effectivePay(cards[0], cs('dishes', null, null, 0)).weekly).toBe(0);
    expect(effectivePay(cards[1], cs('rides', null, null, 750))).toMatchObject({ weekly: 7.5, label: '$7.50/week', source: 'override' });
    expect(effectivePay(cards[5], cs('own-room', null, null, 500)).weekly).toBe(0);
    // Unicorn Space time is never paid, even with a parent override.
    expect(effectivePay(cards[4], cs('painting', null, null, 500)).weekly).toBe(0);
  });
});

describe('potentialAllowance', () => {
  it('pays kids for paid in-play cards they own; adults are listed but not paid', () => {
    const s = state({
      cardStates: {
        dishes: cs('dishes', 'k'),
        mowing: cs('mowing', 'k'),
        rides: cs('rides', 'k'), // unpaid
        'wild-move': cs('wild-move', 'k', true, 2000), // activated wild card with an override
      },
    });
    const a = potentialAllowance(cards, s);
    expect(a.byKid.k.total).toBeCloseTo(10 + 9 + 20);
    expect(a.byKid.k.lines.map((l) => l.card.id)).toEqual(['dishes', 'mowing', 'wild-move']);
    expect(a.heldByAdults).toEqual([]);
    const s2 = state({ cardStates: { dishes: cs('dishes', 'a'), mowing: cs('mowing', 'k', false) } });
    const a2 = potentialAllowance(cards, s2);
    expect(a2.byKid.k.total).toBe(0);
    expect(a2.heldByAdults.map((l) => l.card.id)).toEqual(['dishes']);
  });
});

describe('helpers', () => {
  it('sharePercent handles zero totals', () => {
    expect(sharePercent(5, 0)).toBe(0);
    expect(sharePercent(5, 20)).toBe(25);
  });
  it('sumHours and unicornHoldings', () => {
    const s = state({ cardStates: { painting: cs('painting', 'a') } });
    expect(sumHours(cards, s)).toBe(16);
    expect(unicornHoldings(cards, s).a.map((c) => c.id)).toEqual(['painting']);
    expect(unicornHoldings(cards, s).b).toEqual([]);
  });
});
