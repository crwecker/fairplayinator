import type { Card } from '../data/types';
import type { Member } from '../repo/types';

type AgeInput = Pick<Member, 'birthYear' | 'role'>;

/**
 * Conservative age. We only store a birth year, so assume the birthday hasn't happened
 * yet this year: currentYear - birthYear - 1. Show it as "about N" in the UI.
 * Returns null when there is no birth year.
 */
export function ageOf(member: Pick<Member, 'birthYear'>, today: Date = new Date()): number | null {
  if (member.birthYear === null) return null;
  return Math.max(0, today.getFullYear() - member.birthYear - 1);
}

export function isKidRole(role: Member['role']): boolean {
  return role === 'teen' || role === 'child';
}

export type AgeFit = 'own' | 'help' | 'not-yet';

/**
 * Adults (parent/adult) without a birth year count as 18+. A teen or child without a
 * birth year is treated as "not yet" until someone enters it on the Family page.
 */
export function ageFit(card: Card, member: AgeInput, today: Date = new Date()): AgeFit {
  const age = ageOf(member, today);
  if (age === null) return isKidRole(member.role) ? 'not-yet' : 'own';
  if (age >= card.minOwnerAge) return 'own';
  if (card.minHelperAge !== undefined && age >= card.minHelperAge) return 'help';
  return 'not-yet';
}

export function canOwn(card: Card, member: AgeInput, today: Date = new Date()): boolean {
  return ageFit(card, member, today) === 'own';
}
