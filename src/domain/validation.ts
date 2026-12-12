// Validation rules shared by the mock repo and mirrored exactly in the SQL functions
// (supabase/migrations/0001_init.sql). Change both together.

import type { SlotId } from '../data/types';
import type { CheckInInput, Member, MemberInput } from '../repo/types';
import { ROLES } from '../repo/types';

export const SLOT_IDS: SlotId[] = ['p1', 'p2', 'a1', 't1', 't2', 'm1', 'k1'];
export const MAX_TEXT = 4000;
export const MAX_NAME = 40;
export const CARD_ID_RE = /^[a-z0-9][a-z0-9-]{0,99}$/;
export const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Returns an error message, or null when valid. */
export function validateCardId(cardId: string): string | null {
  return CARD_ID_RE.test(cardId) ? null : 'Unknown card id.';
}

export const MAX_PAY_CENTS = 100000;

/** Allowance override: null (use default), or whole cents 0..100000. */
export function validateCardPay(cents: number | null): string | null {
  if (cents === null) return null;
  if (!Number.isInteger(cents) || cents < 0 || cents > MAX_PAY_CENTS) return 'Pay must be between $0 and $1,000 a week.';
  return null;
}

export function validateText(text: string): string | null {
  return text.length <= MAX_TEXT ? null : `Keep it under ${MAX_TEXT} characters.`;
}

export function validateMember(
  input: MemberInput,
  others: Member[],
  currentYear: number = new Date().getFullYear(),
): string | null {
  const name = input.name.trim();
  if (name.length < 1 || name.length > MAX_NAME) return `Name must be 1 to ${MAX_NAME} characters.`;
  if (!ROLES.includes(input.role)) return 'Pick a role.';
  if (input.birthYear !== null) {
    if (!Number.isInteger(input.birthYear) || input.birthYear < 1900 || input.birthYear > currentYear) {
      return 'Birth year looks wrong.';
    }
  }
  if (input.slot !== null) {
    if (!SLOT_IDS.includes(input.slot)) return 'Unknown slot.';
    if (others.some((m) => m.id !== input.id && m.slot === input.slot)) {
      return `Slot ${input.slot} is already taken by someone else.`;
    }
  }
  if (!COLOR_RE.test(input.color)) return 'Color must look like #2563eb.';
  return null;
}

export function validateCheckIn(input: CheckInInput, memberIds: Set<string>): string | null {
  if (!DATE_RE.test(input.heldOn) || Number.isNaN(Date.parse(input.heldOn))) return 'Pick a date.';
  for (const id of input.attendees) {
    if (!memberIds.has(id)) return 'An attendee is not in the family.';
  }
  for (const t of [input.wins, input.struggles, input.redeals, input.notes]) {
    const err = validateText(t);
    if (err) return err;
  }
  return null;
}
