import { describe, expect, it } from 'vitest';
import type { AppState } from '../repo/types';
import { nextPref, prefCardIds, prefOf } from './prefs';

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
  it('toggles: same kind clears, other kind replaces', () => {
    expect(nextPref(null, 'favorite')).toBe('favorite');
    expect(nextPref('favorite', 'favorite')).toBeNull();
    expect(nextPref('favorite', 'hidden')).toBe('hidden');
    expect(nextPref('hidden', 'favorite')).toBe('favorite');
  });
});
