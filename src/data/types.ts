// Shared types for the Fairplayinator deck and family roster.
// The deck (src/data/cards/*) is static data written in our own words, crediting
// "Fair Play" by Eve Rodsky (2019) for the system it implements.

/** Suits follow the book's structure; Unicorn Space cards are personal, not workload. */
export type SuitId = 'home' | 'out' | 'caregiving' | 'magic' | 'wild' | 'unicorn';

/** How often the work comes up. hoursPerWeek is always the weekly average. */
export type Frequency = 'daily' | 'weekly' | 'monthly' | 'seasonal' | 'occasional';

/**
 * Household slots used by placeholder baseline data, so the deck and placeholders never
 * name real people. Each roster member maps to one slot (see family.example.json).
 * p1, p2: the parents. a1: another adult at home. t1, t2: older teens. m1: younger teen. k1: child.
 */
export type SlotId = 'p1' | 'p2' | 'a1' | 't1' | 't2' | 'm1' | 'k1';

export interface Card {
  /** Stable kebab-case id; used as the database key, never change once shipped. */
  id: string;
  /** Generic task name, e.g. "Dishes". */
  name: string;
  suit: SuitId;
  /** One sentence, our own words. */
  summary: string;
  /** Estimated hours per week for this household, averaged (seasonal work spread over the year). */
  hoursPerWeek: number;
  /**
   * A personal responsibility everyone does for themselves (own room, own laundry...).
   * Never dealt to a single owner, never paid, and left out of workload totals.
   */
  expected?: boolean;
  /**
   * Default allowance for a kid who owns the whole card (all of CPE) and meets the agreed
   * standard. Omit for unpaid cards (adult-only, expected, unicorn and wild cards).
   * Parents can override it per family in the app.
   */
  pay?: CardPay;
  frequency: Frequency;
  /** A "daily grind" card: work that recurs every day on a fixed schedule. */
  dailyGrind: boolean;
  /** Conception: noticing the need and deciding what "done" looks like. */
  conception: string;
  /** Planning: logistics, scheduling, supplies, coordination. */
  planning: string;
  /** Execution: actually doing it, start to finish. */
  execution: string;
  /** Example Minimum Standard of Care statements, as a starting point to agree on. */
  mscExamples: string[];
  /** Practical tips for running this card well. */
  implementation: string[];
  /** Youngest age that can realistically own the whole card (all of CPE). 18 = adults only. */
  minOwnerAge: number;
  /** Youngest age that can help with execution under someone else's ownership. */
  minHelperAge?: number;
  /** Notes on age fit, safety, or legal limits (e.g. driving). */
  ageNotes?: string;
  /** Part of the starter "Happy Hand": a small first set of cards to deal when the family begins. */
  happyHand?: boolean;
  /** Anything else worth knowing. */
  notes?: string;
}

export type CardPay = { amount: number; per: 'week' } | { amount: number; per: 'time'; timesPerWeek: number };

/** Weekly estimate of a card's default pay, in dollars (0 when unpaid or expected). */
export function weeklyPay(card: Pick<Card, 'pay' | 'expected'>): number {
  const pay = card.pay;
  if (!pay || card.expected) return 0;
  return pay.per === 'week' ? pay.amount : pay.amount * pay.timesPerWeek;
}

/** Placeholder baseline: who does this card today, as percent shares by slot. Sums to 100. */
export type BaselineSplit = Partial<Record<SlotId, number>>;
