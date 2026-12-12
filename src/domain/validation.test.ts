import { describe, expect, it } from 'vitest';
import type { Member } from '../repo/types';
import { validateCheckIn, validateMember } from './validation';

const ids = new Set(['a', 'b']);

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
