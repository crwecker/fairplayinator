import type { BaselineSplit } from './types';

// PLACEHOLDER DATA: guesses for the family to replace on the Baseline page.
// Keyed by card id; shares are percents by household slot (see SlotId) and sum to 100.
export const baselinePlaceholders: Record<string, BaselineSplit> = {
  dishes: { p2: 60, p1: 40 },
};
