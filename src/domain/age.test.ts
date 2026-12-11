import { describe, expect, it } from 'vitest';
import type { Card } from '../data/types';
import { ageFit, ageOf } from './age';

const today = new Date('2026-12-11T12:00:00');
const card = { minOwnerAge: 13, minHelperAge: 8 } as Card;

describe('age', () => {
  it('is conservative: year difference minus one', () => {
    expect(ageOf({ birthYear: 2008 }, today)).toBe(17);
    expect(ageOf({ birthYear: null }, today)).toBeNull();
  });
  it('fits by owner and helper age', () => {
    expect(ageFit(card, { birthYear: 2012, role: 'teen' }, today)).toBe('own'); // about 13
    expect(ageFit(card, { birthYear: 2014, role: 'child' }, today)).toBe('help'); // about 11
    expect(ageFit(card, { birthYear: 2020, role: 'child' }, today)).toBe('not-yet'); // about 5
  });
  it('treats adults without a birth year as adults and kids without one as not yet', () => {
    expect(ageFit(card, { birthYear: null, role: 'parent' }, today)).toBe('own');
    expect(ageFit(card, { birthYear: null, role: 'teen' }, today)).toBe('not-yet');
  });
});
