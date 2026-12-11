import type { SuitId } from '../data/types';

export interface SuitInfo {
  id: SuitId;
  label: string;
  short: string;
  /** CSS color for borders, chips and bars. */
  color: string;
  blurb: string;
  icon: string;
}

export const SUITS: SuitInfo[] = [
  { id: 'home', label: 'Home', short: 'Home', color: 'var(--color-suit-home)', icon: '⌂', blurb: 'Running the house itself: food, cleaning, money, repairs.' },
  { id: 'out', label: 'Out', short: 'Out', color: 'var(--color-suit-out)', icon: '➜', blurb: 'Work that happens out in the world: driving, errands, school and activities.' },
  { id: 'caregiving', label: 'Caregiving', short: 'Care', color: 'var(--color-suit-caregiving)', icon: '♥', blurb: 'Looking after people: health, routines, homework, feelings.' },
  { id: 'magic', label: 'Magic', short: 'Magic', color: 'var(--color-suit-magic)', icon: '✦', blurb: 'The extras that make family life feel special: birthdays, holidays, traditions.' },
  { id: 'wild', label: 'Wild', short: 'Wild', color: 'var(--color-suit-wild)', icon: '⚡', blurb: 'Big life events that land without warning. Out of play until one happens.' },
  { id: 'unicorn', label: 'Unicorn Space', short: 'Unicorn', color: 'var(--color-suit-unicorn)', icon: '★', blurb: 'Personal time for what makes each person interesting. Not chores.' },
];

export const SUIT_BY_ID: Record<SuitId, SuitInfo> = Object.fromEntries(SUITS.map((s) => [s.id, s])) as Record<SuitId, SuitInfo>;
