import { describe, expect, it } from 'vitest';
import type { Member } from '../repo/types';
import { mapPlaceholders } from './baselineMapping';

const m = (id: string, slot: Member['slot']): Member => ({ id, name: id, role: 'adult', birthYear: null, slot, color: '#000000', createdAt: '' });

describe('mapPlaceholders', () => {
  it('maps slots to members', () => {
    const out = mapPlaceholders({ x: { p1: 60, p2: 40 } }, [m('A', 'p1'), m('B', 'p2')]);
    expect(out.x).toEqual([{ memberId: 'A', percent: 60 }, { memberId: 'B', percent: 40 }]);
  });
  it('folds missing slots proportionally and still sums to 100', () => {
    const out = mapPlaceholders({ x: { p1: 33, p2: 33, k1: 34 } }, [m('A', 'p1'), m('B', 'p2')]);
    expect(out.x.reduce((a, s) => a + s.percent, 0)).toBe(100);
    expect(out.x).toHaveLength(2);
  });
  it('keeps empty splits as nobody and skips splits with no present slot', () => {
    const out = mapPlaceholders({ none: {}, gone: { k1: 100 } }, [m('A', 'p1')]);
    expect(out.none).toEqual([]);
    expect(out.gone).toBeUndefined();
  });
});
