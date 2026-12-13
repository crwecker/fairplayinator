import { describe, expect, it } from 'vitest';
import { REVEAL, dragOffset, lockIntent, settle, suppressesClick } from './swipe';

describe('swipe gestures', () => {
  it('locks horizontal only for a clear sideways move', () => {
    expect(lockIntent(5, 2)).toBe('undecided');
    expect(lockIntent(-14, 3)).toBe('horizontal');
    expect(lockIntent(-12, 20)).toBe('vertical'); // mostly vertical: a scroll
    expect(lockIntent(3, -30)).toBe('vertical');
    expect(lockIntent(11, 11)).toBe('vertical'); // ties go to scrolling
  });

  it('clamps the drag to the left and to the action width', () => {
    expect(dragOffset(0, 30)).toBe(0);
    expect(dragOffset(0, -40)).toBe(-40);
    expect(dragOffset(0, -400)).toBe(-REVEAL);
    expect(dragOffset(-REVEAL, 30)).toBe(-REVEAL + 30);
  });

  it('settles open past half way, closed otherwise', () => {
    expect(settle(-REVEAL / 2 - 1)).toBe(-REVEAL);
    expect(settle(-REVEAL / 2)).toBe(0);
    expect(settle(-5)).toBe(0);
  });
});

describe('click suppression', () => {
  it('keeps taps after a right swipe or a short left swipe that ends closed', () => {
    expect(suppressesClick(settle(dragOffset(0, 30)), 0)).toBe(false); // right swipe
    expect(suppressesClick(settle(dragOffset(0, -8)), -8)).toBe(false); // tiny wiggle
  });
  it('swallows the click after a real left drag or when the row ends open', () => {
    expect(suppressesClick(settle(dragOffset(0, -30)), -30)).toBe(true); // dragged left, snapped closed
    expect(suppressesClick(-REVEAL, -100)).toBe(true);
  });
});
