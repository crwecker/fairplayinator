import { describe, expect, it } from 'vitest';
import type { Member } from '../repo/types';
import { validateCheckIn, validateMember, validateShares } from './validation';

const ids = new Set(['a', 'b']);

describe('validateShares', () => {
  it('accepts 100 total, empty, and drops zeros', () => {
    expect(validateShares([{ memberId: 'a', percent: 60 }, { memberId: 'b', percent: 40 }], ids)).toBeNull();
    expect(validateShares([], ids)).toBeNull();
    expect(validateShares([{ memberId: 'a', percent: 0 }], ids)).toBeNull();
    expect(validateShares([{ memberId: 'a', percent: 100 }, { memberId: 'b', percent: 0 }], ids)).toBeNull();
  });
  it('rejects bad totals, fractions, unknown and duplicate members', () => {
    expect(validateShares([{ memberId: 'a', percent: 90 }], ids)).toMatch(/100/);
    expect(validateShares([{ memberId: 'a', percent: 50.5 }, { memberId: 'b', percent: 49.5 }], ids)).toBeTruthy();
    expect(validateShares([{ memberId: 'z', percent: 100 }], ids)).toBeTruthy();
    expect(validateShares([{ memberId: 'a', percent: 50 }, { memberId: 'a', percent: 50 }], ids)).toBeTruthy();
    expect(validateShares([{ memberId: 'a', percent: -10 }, { memberId: 'b', percent: 110 }], ids)).toBeTruthy();
  });
});

describe('validateMember', () => {
  const others: Member[] = [{ id: 'x', name: 'X', role: 'parent', birthYear: null, slot: 'p1', color: '#000000', createdAt: '' }];
  const base = { name: 'Sam', role: 'teen' as const, birthYear: 2010, slot: 't1' as const, color: '#123abc' };
  it('accepts a valid member', () => expect(validateMember(base, others, 2026)).toBeNull());
  it('rejects empty name, taken slot, bad color, future birth year', () => {
    expect(validateMember({ ...base, name: '  ' }, others, 2026)).toBeTruthy();
    expect(validateMember({ ...base, slot: 'p1' }, others, 2026)).toMatch(/taken/);
    expect(validateMember({ ...base, slot: 'p1', id: 'x' }, others, 2026)).toBeNull();
    expect(validateMember({ ...base, color: 'red' }, others, 2026)).toBeTruthy();
    expect(validateMember({ ...base, birthYear: 2030 }, others, 2026)).toBeTruthy();
  });
});

describe('validateCheckIn', () => {
  const base = { heldOn: '2026-12-06', attendees: ['a'], wins: '', struggles: '', redeals: '', notes: '' };
  it('validates date and attendees', () => {
    expect(validateCheckIn(base, ids)).toBeNull();
    expect(validateCheckIn({ ...base, heldOn: 'soon' }, ids)).toBeTruthy();
    expect(validateCheckIn({ ...base, attendees: ['nope'] }, ids)).toBeTruthy();
  });
});
