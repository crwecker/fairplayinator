// Chore validation, mirrored exactly in supabase/migrations/0003_chores.sql.
import type { ChoreInput, ChoreLogInput } from './types';

export const MAX_CHORE_NAME = 80;
export const MAX_CHORE_NOTE = 500;
export const MIN_CHORE_PRICE_CENTS = 100;
export const MAX_CHORE_PRICE_CENTS = 50000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function validateChore(input: ChoreInput): string | null {
  const name = input.name.trim();
  if (name.length < 1 || name.length > MAX_CHORE_NAME) return `Chore name must be 1 to ${MAX_CHORE_NAME} characters.`;
  if (!Number.isInteger(input.priceCents) || input.priceCents < MIN_CHORE_PRICE_CENTS || input.priceCents > MAX_CHORE_PRICE_CENTS) {
    return 'Price must be between $1 and $500.';
  }
  if (input.note.length > MAX_CHORE_NOTE) return `Keep the note under ${MAX_CHORE_NOTE} characters.`;
  return null;
}

export function validateChoreLog(input: ChoreLogInput): string | null {
  if (!DATE_RE.test(input.doneOn) || Number.isNaN(Date.parse(input.doneOn))) return 'Pick a date.';
  if (input.note.length > MAX_CHORE_NOTE) return `Keep the note under ${MAX_CHORE_NOTE} characters.`;
  return null;
}

/** "$10" or "$7.50" from cents. */
export function fmtCents(cents: number): string {
  return cents % 100 === 0 ? `$${(cents / 100).toLocaleString('en-US')}` : `$${(cents / 100).toFixed(2)}`;
}

/** Parse a dollar string ("10", "7.5", "$8") to cents, or null if it isn't a number. */
export function parseDollars(text: string): number | null {
  const t = text.trim().replace(/^\$/, '');
  if (t === '' || !/^\d+(\.\d{0,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}
