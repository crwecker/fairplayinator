// Validation rules shared by the mock repo and mirrored exactly in the SQL functions
// (supabase/migrations/0001_init.sql). Change both together.

import type { SlotId } from '../data/types';
import type { BaselineShare, CheckInInput, Member, MemberInput } from '../repo/types';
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

/**
 * Baseline shares: zero shares are dropped; the rest must be whole numbers 1..100, one per
 * member, for existing members, summing to exactly 100. An empty list means "nobody does it".
 */
export function normalizeShares(shares: BaselineShare[]): BaselineShare[] {
  return shares.filter((s) => s.percent !== 0);
}

export function validateShares(shares: BaselineShare[], memberIds: Set<string>): string | null {
  const kept = normalizeShares(shares);
  const seen = new Set<string>();
  let total = 0;
  for (const s of kept) {
    if (!Number.isInteger(s.percent) || s.percent < 1 || s.percent > 100) {
      return 'Each share must be a whole number from 0 to 100.';
    }
    if (!memberIds.has(s.memberId)) return 'A share refers to someone who is not in the family.';
    if (seen.has(s.memberId)) return 'Each person can appear only once.';
    seen.add(s.memberId);
    total += s.percent;
  }
  if (kept.length > 0 && total !== 100) return `Shares must add up to 100% (now ${total}%).`;
  return null;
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
