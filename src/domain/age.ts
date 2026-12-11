import type { Card } from '../data/types';
import type { Member } from '../repo/types';

/** Adults (no birth year) count as 18+. Age is approximate: current year - birth year. */
export function ageOf(member: Pick<Member, 'birthYear'>, today: Date = new Date()): number | null {
  if (member.birthYear === null) return null;
  return today.getFullYear() - member.birthYear;
}

export type AgeFit = 'own' | 'help' | 'not-yet';

export function ageFit(card: Card, member: Pick<Member, 'birthYear'>, today: Date = new Date()): AgeFit {
  const age = ageOf(member, today);
  if (age === null || age >= card.minOwnerAge) return 'own';
  if (card.minHelperAge !== undefined && age >= card.minHelperAge) return 'help';
  return 'not-yet';
}

export function canOwn(card: Card, member: Pick<Member, 'birthYear'>, today: Date = new Date()): boolean {
  return ageFit(card, member, today) === 'own';
}
