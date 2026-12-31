import { describe, expect, it } from 'vitest';
import { cards, cardsById } from '../data/cards';
import type { CardState } from '../repo/types';
import { changedDetails, detailsOf, familyCard, familyDeck } from './familyDeck';
import { validateCardDetails } from './validation';

const cs = (cardId: string, extra: Partial<CardState>): CardState => ({
  cardId, ownerId: null, ownedSince: null, inPlay: null, agreedMsc: '', notes: '', payCents: null, updatedAt: '', updatedBy: null, ...extra,
});
const dishes = cardsById.dishes;
const full = { ...detailsOf(dishes), name: 'Feed the axolotl', suit: 'magic' as const };

describe('familyDeck', () => {
  it('is the built-in deck, in order, when nothing is changed', () => {
    expect(familyDeck({}).map((c) => c.id)).toEqual(cards.map((c) => c.id));
  });

  it('applies changes and adds cards, grouped by suit', () => {
    const deck = familyDeck({
      dishes: cs('dishes', { details: { happyHand: false, minHelperAge: null } }),
      'custom-1': cs('custom-1', { custom: true, details: full }),
    });
    const d = deck.find((c) => c.id === 'dishes')!;
    expect(d).toMatchObject({ happyHand: false, name: dishes.name, conception: dishes.conception });
    expect(d.minHelperAge).toBeUndefined();
    const i = deck.findIndex((c) => c.id === 'custom-1');
    expect(deck[i]).toMatchObject({ name: 'Feed the axolotl', custom: true, conception: '', mscExamples: [] });
    expect([deck[i - 1].suit, deck[i + 1].suit]).toEqual(['magic', 'wild']);
    expect(cardsById.dishes.happyHand).toBe(true);
  });

  it('ignores state for unknown cards that were not added by the family', () => {
    expect(familyCard('gone', cs('gone', {}))).toBeNull();
    expect(familyDeck({ gone: cs('gone', {}) })).toHaveLength(cards.length);
  });
});

describe('changedDetails', () => {
  it('keeps only what differs, including a cleared helper age', () => {
    expect(changedDetails(dishes, detailsOf(dishes))).toEqual({});
    expect(changedDetails(dishes, { ...detailsOf(dishes), happyHand: false, minHelperAge: null })).toEqual({ happyHand: false, minHelperAge: null });
  });
});

describe('validateCardDetails', () => {
  it('accepts every built-in card', () => {
    for (const c of cards) expect(validateCardDetails(detailsOf(c), true), c.id).toBeNull();
  });
  it('rejects bad values', () => {
    expect(validateCardDetails({}, false)).toBeNull();
    expect(validateCardDetails({}, true)).toBeTruthy();
    for (const bad of [
      { name: ' ' }, { name: 'x'.repeat(81) }, { summary: 'x'.repeat(301) }, { suit: 'spades' }, { frequency: 'never' },
      { hoursPerWeek: NaN }, { hoursPerWeek: -1 }, { hoursPerWeek: 169 }, { expected: 'yes' }, { minOwnerAge: 1.5 }, { minOwnerAge: 100 },
      { minOwnerAge: 5, minHelperAge: 6 }, { pay: 5 },
    ]) {
      expect(validateCardDetails(bad as never, false), JSON.stringify(bad)).toBeTruthy();
    }
  });
});
