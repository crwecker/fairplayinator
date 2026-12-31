import { describe, expect, it } from 'vitest';
import type { AppState } from '../repo/types';
import { cards } from '../data/cards';
import { validateCardId } from './validation';
import { choreKey, nextPref, prefCardIds, prefOf, starredFirst } from './prefs';

const state = {
  members: [],
  cardStates: {},
  events: [],
  checkIns: [],
  prefs: [
    { memberId: 'a', cardId: 'dishes', kind: 'favorite' },
    { memberId: 'a', cardId: 'laundry', kind: 'hidden' },
    { memberId: 'b', cardId: 'dishes', kind: 'hidden' },
  ],
} as AppState;

describe('prefs', () => {
  it('reads per person', () => {
    expect(prefOf(state, 'a', 'dishes')).toBe('favorite');
    expect(prefOf(state, 'b', 'dishes')).toBe('hidden');
    expect(prefOf(state, 'b', 'laundry')).toBeNull();
    expect([...prefCardIds(state, 'a', 'hidden')]).toEqual(['laundry']);
    expect(prefOf({ ...state, prefs: undefined }, 'a', 'dishes')).toBeNull();
  });
  it('puts only my starred chores first, keeping the order otherwise', () => {
    const s = { ...state, prefs: [{ memberId: 'a', cardId: choreKey('c'), kind: 'favorite' }] } as AppState;
    const chores = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
    expect(starredFirst(chores, s, 'a').map((c) => c.id)).toEqual(['c', 'a', 'b', 'd']);
    expect(starredFirst(chores, s, 'b')).toEqual(chores);
  });
  it('gives chores a key the server accepts and no card uses', () => {
    expect(validateCardId(choreKey('0b9d6a3e-2f4c-4e55-9a51-1c2d3e4f5a6b'))).toBeNull();
    expect(cards.filter((c) => c.id.startsWith('chore-'))).toEqual([]);
  });
  it('toggles: same kind clears, other kind replaces', () => {
    expect(nextPref(null, 'favorite')).toBe('favorite');
    expect(nextPref('favorite', 'favorite')).toBeNull();
    expect(nextPref('favorite', 'hidden')).toBe('hidden');
    expect(nextPref('hidden', 'favorite')).toBe('favorite');
  });
});
