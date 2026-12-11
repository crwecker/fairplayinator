// Deck sanity checks. These depend on the full card content landing in src/data/cards.
import { describe, expect, it } from 'vitest';
import { cards, cardsById } from './cards';
import { baselinePlaceholders } from './baseline-placeholders';

describe('deck', () => {
  it('has at least 100 cards with unique ids', () => {
    expect(cards.length).toBeGreaterThanOrEqual(100);
    expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
  });

  it('uses database-safe ids', () => {
    for (const c of cards) expect(c.id, c.id).toMatch(/^[a-z0-9][a-z0-9-]{0,99}$/);
  });

  it('every card has non-empty CPE and MSC examples', () => {
    for (const c of cards) {
      expect(c.conception.trim(), `${c.id} conception`).not.toBe('');
      expect(c.planning.trim(), `${c.id} planning`).not.toBe('');
      expect(c.execution.trim(), `${c.id} execution`).not.toBe('');
      expect(c.mscExamples.length, `${c.id} msc`).toBeGreaterThan(0);
      expect(c.hoursPerWeek, `${c.id} hours`).toBeGreaterThanOrEqual(0);
    }
  });

  it('every placeholder baseline references a real card and sums to 100', () => {
    for (const [id, split] of Object.entries(baselinePlaceholders)) {
      const card = cardsById[id];
      expect(card, `placeholder for unknown card ${id}`).toBeDefined();
      const total = Object.values(split).reduce((a, b) => a + (b ?? 0), 0);
      if (card?.suit === 'unicorn' && total === 0) continue;
      expect(total, `${id} total`).toBe(100);
    }
  });

  it('every non-unicorn card has a placeholder baseline', () => {
    const missing = cards.filter((c) => c.suit !== 'unicorn' && !baselinePlaceholders[c.id]).map((c) => c.id);
    expect(missing).toEqual([]);
  });
});
