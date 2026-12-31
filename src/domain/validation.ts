// Validation rules shared by the mock repo and mirrored exactly in the SQL functions
// (supabase/migrations/0001_init.sql). Change both together.

import type { Frequency, SlotId, SuitId } from '../data/types';
import type { CardDetails, CheckInInput, Member, MemberInput, NewFamilyInput } from '../repo/types';
import { CPE_PARTS, ROLES } from '../repo/types';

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

/** `part` is typed as string because the server checks it at runtime too. */
export function validateCpe(part: string, text: string): string | null {
  if (!(CPE_PARTS as string[]).includes(part)) return 'Pick conception, planning or execution.';
  return validateText(text);
}

export const SUIT_IDS: SuitId[] = ['home', 'out', 'caregiving', 'magic', 'wild', 'unicorn'];
export const FREQUENCIES: Frequency[] = ['daily', 'weekly', 'monthly', 'seasonal', 'occasional'];
export const MAX_CARD_NAME = 80;
export const MAX_CARD_SUMMARY = 300;
export const MAX_CARD_HOURS = 168;
/** Cards one family can add. */
export const MAX_CUSTOM_CARDS = 300;
export const DETAIL_KEYS = [
  'name', 'summary', 'suit', 'hoursPerWeek', 'frequency', 'dailyGrind', 'happyHand', 'expected', 'minOwnerAge', 'minHelperAge',
] as const satisfies (keyof CardDetails)[];

/** Mirrored in fp__card_details_error (0006). `full`: an added card needs every field. */
export function validateCardDetails(d: CardDetails, full: boolean): string | null {
  const keys = Object.keys(d);
  if (keys.some((k) => !(DETAIL_KEYS as readonly string[]).includes(k))) return 'Unknown card field.';
  if (full && DETAIL_KEYS.some((k) => d[k] === undefined)) return 'Some card fields are missing.';
  if (d.name !== undefined && (typeof d.name !== 'string' || d.name.trim() === '' || d.name.length > MAX_CARD_NAME)) {
    return `Card name must be 1 to ${MAX_CARD_NAME} characters.`;
  }
  if (d.summary !== undefined && (typeof d.summary !== 'string' || d.summary.length > MAX_CARD_SUMMARY)) {
    return `Keep the summary under ${MAX_CARD_SUMMARY} characters.`;
  }
  if (d.suit !== undefined && !SUIT_IDS.includes(d.suit)) return 'Pick a suit.';
  if (d.frequency !== undefined && !FREQUENCIES.includes(d.frequency)) return 'Pick how often it comes up.';
  if (d.hoursPerWeek !== undefined && !(typeof d.hoursPerWeek === 'number' && d.hoursPerWeek >= 0 && d.hoursPerWeek <= MAX_CARD_HOURS)) {
    return `Hours per week must be 0 to ${MAX_CARD_HOURS}.`;
  }
  for (const k of ['dailyGrind', 'happyHand', 'expected'] as const) {
    if (d[k] !== undefined && typeof d[k] !== 'boolean') return 'Tags must be on or off.';
  }
  const age = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 99;
  if (d.minOwnerAge !== undefined && !age(d.minOwnerAge)) return 'Ages must be whole numbers from 0 to 99.';
  if (d.minHelperAge != null && !age(d.minHelperAge)) return 'Ages must be whole numbers from 0 to 99.';
  if (d.minHelperAge != null && d.minOwnerAge !== undefined && d.minHelperAge > d.minOwnerAge) {
    return "The helper age can't be older than the owner age.";
  }
  return null;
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

export const MAX_FAMILY_NAME = 60;
export const MIN_PASSPHRASE = 10;
export const MAX_FIRST_MEMBERS = 12;

/** Case- and space-insensitive key for family names (unique per database). */
export function familyKey(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Start-a-family input, mirrored in fp_create_family (0004). `takenNames` holds the
 * familyKey of existing families (mock only; the server checks its own table).
 */
export function validateNewFamily(input: NewFamilyInput, takenNames: Set<string> = new Set(), currentYear: number = new Date().getFullYear()): string | null {
  const name = input.name.trim();
  if (name.length < 1 || name.length > MAX_FAMILY_NAME) return `Family name must be 1 to ${MAX_FAMILY_NAME} characters.`;
  if (input.passphrase.length < MIN_PASSPHRASE) return 'Use a passphrase of at least 10 characters (a short phrase works well).';
  if (input.members.length < 1 || input.members.length > MAX_FIRST_MEMBERS) return 'Add 1 to 12 people.';
  for (const m of input.members) {
    const err = validateMember({ ...m, slot: null }, [], currentYear);
    if (err) return err;
  }
  if (!input.members.some((m) => m.role === 'parent')) return 'Add at least one parent.';
  if (takenNames.has(familyKey(name))) return 'That family name is taken.';
  return null;
}
