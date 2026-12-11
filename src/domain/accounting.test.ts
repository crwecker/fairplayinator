import { describe, expect, it } from 'vitest';
import type { Card } from '../data/types';
import type { AppState } from '../repo/types';
import { baselineLedger, isInPlay, ownershipLedger, sharePercent, sumWork, UNOWNED, unicornHoldings } from './accounting';

function card(id: string, suit: Card['suit'], hoursPerWeek: number, hireOutPerWeek?: number): Card {
  return {
    id,
    name: id,
    suit,
    summary: 's',
    hoursPerWeek,
    hireOutPerWeek,
    frequency: 'weekly',
    dailyGrind: false,
    conception: 'c',
    planning: 'p',
    execution: 'e',
    mscExamples: ['m'],
    implementation: [],
    minOwnerAge: 18,
  };
}

const cards: Card[] = [
  card('dishes', 'home', 10, 100),
  card('rides', 'out', 4), // no hire-out price -> $0
  card('wild-move', 'wild', 20, 500), // out of play by default
  card('painting', 'unicorn', 3), // never workload
];

function state(partial: Partial<AppState> = {}): AppState {
  return {
    members: [
      { id: 'a', name: 'A', role: 'parent', birthYear: null, slot: 'p1', color: '#000000', createdAt: '' },
      { id: 'b', name: 'B', role: 'parent', birthYear: null, slot: 'p2', color: '#000000', createdAt: '' },
    ],
    cardStates: {},
    baselines: {},
    events: [],
    checkIns: [],
    ...partial,
  };
}

const cs = (cardId: string, ownerId: string | null, inPlay: boolean | null = null) => ({
  cardId,
  ownerId,
  ownedSince: null,
  inPlay,
  agreedMsc: '',
  notes: '',
  updatedAt: '',
  updatedBy: null,
});

describe('isInPlay', () => {
  it('defaults wild cards out of play and others in play', () => {
    expect(isInPlay(cards[0])).toBe(true);
    expect(isInPlay(cards[2])).toBe(false);
    expect(isInPlay(cards[2], { inPlay: true })).toBe(true);
    expect(isInPlay(cards[0], { inPlay: false })).toBe(false);
  });
});

describe('baselineLedger', () => {
  it('splits hours and dollars by percent over in-play non-unicorn cards', () => {
    const s = state({
      baselines: {
        dishes: { cardId: 'dishes', isPlaceholder: false, shares: [{ memberId: 'a', percent: 70 }, { memberId: 'b', percent: 30 }], updatedAt: '' },
        rides: { cardId: 'rides', isPlaceholder: true, shares: [{ memberId: 'b', percent: 100 }], updatedAt: '' },
        'wild-move': { cardId: 'wild-move', isPlaceholder: true, shares: [{ memberId: 'a', percent: 100 }], updatedAt: '' },
        painting: { cardId: 'painting', isPlaceholder: true, shares: [{ memberId: 'a', percent: 100 }], updatedAt: '' },
      },
    });
    const l = baselineLedger(cards, s);
    expect(l.byMember.a).toEqual({ hours: 7, dollars: 70 });
    expect(l.byMember.b).toEqual({ hours: 3 + 4, dollars: 30 });
    expect(l.byMember[UNOWNED]).toEqual({ hours: 0, dollars: 0 });
    expect(l.total).toEqual({ hours: 14, dollars: 100 });
  });

  it('puts unrecorded, nobody and leftover percent in the unowned bucket', () => {
    const s = state({
      baselines: {
        dishes: { cardId: 'dishes', isPlaceholder: false, shares: [{ memberId: 'a', percent: 60 }], updatedAt: '' },
      },
    });
    const l = baselineLedger(cards, s);
    expect(l.byMember.a.hours).toBeCloseTo(6);
    expect(l.byMember[UNOWNED].hours).toBeCloseTo(4 + 4);
    expect(l.byMember[UNOWNED].dollars).toBeCloseTo(40);
  });

  it('counts an activated wild card', () => {
    const s = state({
      cardStates: { 'wild-move': cs('wild-move', null, true) },
      baselines: { 'wild-move': { cardId: 'wild-move', isPlaceholder: false, shares: [{ memberId: 'b', percent: 100 }], updatedAt: '' } },
    });
    expect(baselineLedger(cards, s).byMember.b).toEqual({ hours: 20, dollars: 500 });
  });
});

describe('ownershipLedger', () => {
  it('gives owners whole cards and leaves the rest unowned', () => {
    const s = state({ cardStates: { dishes: cs('dishes', 'b'), painting: cs('painting', 'a'), 'wild-move': cs('wild-move', 'a') } });
    const l = ownershipLedger(cards, s);
    expect(l.byMember.b).toEqual({ hours: 10, dollars: 100 });
    expect(l.byMember.a).toEqual({ hours: 0, dollars: 0 });
    expect(l.byMember[UNOWNED]).toEqual({ hours: 4, dollars: 0 });
    expect(l.total).toEqual({ hours: 14, dollars: 100 });
  });

  it('excludes cards marked out of play', () => {
    const s = state({ cardStates: { dishes: cs('dishes', 'a', false) } });
    expect(ownershipLedger(cards, s).total.hours).toBe(4);
  });
});

describe('helpers', () => {
  it('sharePercent handles zero totals', () => {
    expect(sharePercent(5, 0)).toBe(0);
    expect(sharePercent(5, 20)).toBe(25);
  });
  it('sumWork and unicornHoldings', () => {
    const s = state({ cardStates: { painting: cs('painting', 'a') } });
    expect(sumWork(cards, s)).toEqual({ hours: 14, dollars: 100 });
    expect(unicornHoldings(cards, s).a.map((c) => c.id)).toEqual(['painting']);
    expect(unicornHoldings(cards, s).b).toEqual([]);
  });
});
