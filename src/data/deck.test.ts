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
    const missing = cards.filter((c) => c.suit !== 'unicorn' && !c.expected && !baselinePlaceholders[c.id]).map((c) => c.id);
    expect(missing).toEqual([]);
  });
});

// Kid-ownable household cards we deliberately leave unpaid, with the reason.
const UNPAID_BY_CHOICE: Record<string, string> = {
  'community-and-volunteering': 'Volunteering and showing up for the community is not paid work.',
  'community-service': 'Service to others is not paid work.',
  'extended-family': 'Keeping up relationships with relatives is not paid work.',
  'extended-family-ties': 'Keeping up relationships with relatives is not paid work.',
  'test-prep': "A teen owning their own test registration and prep is their own schooling, which is expected.",
};

describe('allowance pay', () => {
  it('adult-only, expected, unicorn and wild cards have no pay', () => {
    for (const c of cards) {
      if (c.minOwnerAge >= 18 || c.expected || c.suit === 'unicorn' || c.suit === 'wild') {
        expect(c.pay, `${c.id} should be unpaid`).toBeUndefined();
      }
    }
  });

  it('every kid-ownable household card is paid unless listed with a reason', () => {
    const missing = cards
      .filter((c) => c.minOwnerAge <= 17 && !c.expected && c.suit !== 'unicorn' && c.suit !== 'wild')
      .filter((c) => !c.pay && !UNPAID_BY_CHOICE[c.id])
      .map((c) => c.id);
    expect(missing).toEqual([]);
    for (const id of Object.keys(UNPAID_BY_CHOICE)) expect(cardsById[id]?.pay, id).toBeUndefined();
  });

  it('pay amounts are sane', () => {
    for (const c of cards) {
      if (!c.pay) continue;
      expect(c.pay.amount, c.id).toBeGreaterThan(0);
      expect(c.pay.amount, c.id).toBeLessThanOrEqual(50);
      if (c.pay.per === 'time') expect(c.pay.timesPerWeek, c.id).toBeGreaterThan(0);
    }
  });

  it('includes the expected personal cards', () => {
    const expected = cards.filter((c) => c.expected).map((c) => c.id);
    expect(expected).toEqual(
      expect.arrayContaining(['own-room', 'own-laundry', 'own-dishes', 'personal-hygiene', 'own-homework', 'own-schedule-and-gear']),
    );
  });
});
