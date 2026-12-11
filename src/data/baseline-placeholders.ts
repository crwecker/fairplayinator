import type { BaselineSplit } from './types';
import { homeBaseline } from './cards/home';
import { outBaseline } from './cards/out';
import { caregivingBaseline } from './cards/caregiving';
import { magicBaseline } from './cards/magic';
import { wildBaseline } from './cards/wild';
import { unicornBaseline } from './cards/unicorn';

// PLACEHOLDER DATA: guesses for the family to replace on the Baseline page.
// Keyed by card id; shares are percents by household slot (see SlotId) and sum to 100.
export const baselinePlaceholders: Record<string, BaselineSplit> = {
  ...homeBaseline,
  ...outBaseline,
  ...caregivingBaseline,
  ...magicBaseline,
  ...wildBaseline,
  ...unicornBaseline,
};
