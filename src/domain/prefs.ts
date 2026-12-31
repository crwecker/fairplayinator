// Per-person card preferences (favorite / hidden), from migration 0004's card_pref.
import type { AppState, CardPrefKind } from '../repo/types';

/** This person's preference for a card, or null. */
export function prefOf(state: AppState, memberId: string, cardId: string): CardPrefKind | null {
  return state.prefs?.find((p) => p.memberId === memberId && p.cardId === cardId)?.kind ?? null;
}

/**
 * Chores share card_pref: a starred chore is a favorite under this key. It fits the card id
 * rule and no card id starts with "chore-", so no migration was needed.
 */
export function choreKey(choreId: string): string {
  return `chore-${choreId}`;
}

/** This person's starred chores first; otherwise the same order. */
export function starredFirst<T extends { id: string }>(chores: T[], state: AppState, memberId: string): T[] {
  const starred = prefCardIds(state, memberId, 'favorite');
  return [...chores].sort((a, b) => Number(starred.has(choreKey(b.id))) - Number(starred.has(choreKey(a.id))));
}

/** Card ids (and chore keys) this person marked with `kind`. */
export function prefCardIds(state: AppState, memberId: string, kind: CardPrefKind): Set<string> {
  return new Set((state.prefs ?? []).filter((p) => p.memberId === memberId && p.kind === kind).map((p) => p.cardId));
}

/** What tapping a button does: the same kind again clears it; the other kind replaces it. */
export function nextPref(current: CardPrefKind | null, tapped: CardPrefKind): CardPrefKind | null {
  return current === tapped ? null : tapped;
}
