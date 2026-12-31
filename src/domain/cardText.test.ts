import { describe, expect, it } from 'vitest';
import { effectiveCpe, effectiveMsc, mscLines, textToStore } from './cardText';

const card = { conception: 'c', planning: 'p', execution: 'e', mscExamples: ['one', 'two'] };

describe('effectiveCpe', () => {
  it('uses the deck text until the family edits that part', () => {
    expect(effectiveCpe(card, undefined, 'planning')).toEqual({ text: 'p', edited: false });
    expect(effectiveCpe(card, { planning: null }, 'planning')).toEqual({ text: 'p', edited: false });
    expect(effectiveCpe(card, { planning: 'ours' }, 'planning')).toEqual({ text: 'ours', edited: true });
    expect(effectiveCpe(card, { planning: 'ours' }, 'execution')).toEqual({ text: 'e', edited: false });
  });
});

describe('effectiveMsc', () => {
  it('replaces the examples with the family standard, one point per line', () => {
    expect(effectiveMsc(card, undefined)).toEqual({ items: ['one', 'two'], edited: false });
    expect(effectiveMsc(card, { agreedMsc: ' \n ' })).toEqual({ items: ['one', 'two'], edited: false });
    expect(effectiveMsc(card, { agreedMsc: 'one\n\nthree' })).toEqual({ items: ['one', 'three'], edited: true });
  });
  it('drops typed bullets but not leading minus signs', () => {
    expect(mscLines('- a\n* b\n\u2022 c\n-5 degrees')).toEqual(['a', 'b', 'c', '-5 degrees']);
  });
});

describe('textToStore', () => {
  it('stores nothing when blank or same as the deck', () => {
    expect(textToStore('  ', 'p')).toBe('');
    expect(textToStore(' p\n', 'p')).toBe('');
    expect(textToStore(' ours ', 'p')).toBe('ours');
  });
});
