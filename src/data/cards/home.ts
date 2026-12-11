import type { BaselineSplit, Card } from '../types';

// Placeholder; the content pass replaces this file.
export const homeCards: Card[] = [
  {
    id: 'dishes',
    name: 'Dishes',
    suit: 'home',
    summary: 'Keeping the kitchen sink clear and clean dishes put away every day.',
    hoursPerWeek: 7,
    hireOutPerWeek: 105,
    frequency: 'daily',
    dailyGrind: true,
    conception: 'Notice when dishes pile up and decide the household rhythm, such as a clear sink every night.',
    planning: 'Keep dish soap and dishwasher pods stocked and decide who unloads when.',
    execution: 'Load, run and unload the dishwasher, hand-wash what cannot go in, and wipe the sink.',
    mscExamples: ['The sink is empty before bed.', 'The dishwasher is unloaded before breakfast.'],
    implementation: ['Run the dishwasher at the same time every night so unloading becomes a habit.'],
    minOwnerAge: 11,
    minHelperAge: 5,
  },
];

// PLACEHOLDER baseline guesses by household slot; the family replaces these in the app.
export const homeBaseline: Record<string, BaselineSplit> = {
  dishes: { p2: 60, p1: 40 },
};
