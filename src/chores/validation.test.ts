import { describe, expect, it } from 'vitest';
import { fmtCents, parseDollars, validateChore, validateChoreLog } from './validation';

describe('validateChore', () => {
  it('accepts names 1..80, prices 0..$500, notes up to 500', () => {
    expect(validateChore({ name: 'Wash the car', priceCents: 1000, note: '' })).toBeNull();
    expect(validateChore({ name: 'x'.repeat(80), priceCents: 100, note: 'n'.repeat(500) })).toBeNull();
    expect(validateChore({ name: 'Big job', priceCents: 50000, note: '' })).toBeNull();
  });
  it('rejects blank or long names, bad prices and long notes', () => {
    expect(validateChore({ name: '   ', priceCents: 100, note: '' })).toBeTruthy();
    expect(validateChore({ name: 'x'.repeat(81), priceCents: 100, note: '' })).toBeTruthy();
    expect(validateChore({ name: 'a', priceCents: 50001, note: '' })).toBeTruthy();
    expect(validateChore({ name: 'a', priceCents: -1, note: '' })).toBeTruthy();
    expect(validateChore({ name: 'a', priceCents: 0, note: '' })).toBeTruthy();
    expect(validateChore({ name: 'a', priceCents: 99, note: '' })).toBeTruthy();
    expect(validateChore({ name: 'a', priceCents: 1.5, note: '' })).toBeTruthy();
    expect(validateChore({ name: 'a', priceCents: 100, note: 'n'.repeat(501) })).toBeTruthy();
  });
});

describe('validateChoreLog', () => {
  it('needs a real date and a short note', () => {
    expect(validateChoreLog({ choreId: 'c', memberId: 'm', doneOn: '2026-12-12', note: '' })).toBeNull();
    expect(validateChoreLog({ choreId: 'c', memberId: 'm', doneOn: 'today', note: '' })).toBeTruthy();
    expect(validateChoreLog({ choreId: 'c', memberId: 'm', doneOn: '2026-12-12', note: 'n'.repeat(501) })).toBeTruthy();
  });
});

describe('money helpers', () => {
  it('formats and parses dollars', () => {
    expect(fmtCents(1000)).toBe('$10');
    expect(fmtCents(750)).toBe('$7.50');
    expect(parseDollars('10')).toBe(1000);
    expect(parseDollars('$7.5')).toBe(750);
    expect(parseDollars('7.555')).toBeNull();
    expect(parseDollars('ten')).toBeNull();
    expect(parseDollars('')).toBeNull();
  });
});
