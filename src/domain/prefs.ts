// Per-person card preferences (favorite / hidden), from migration 0004's card_pref.
import type { AppState, CardPrefKind } from '../repo/types';

/** This person's preference for a card, or null. */
export function prefOf(state: AppState, memberId: string, cardId: string): CardPrefKind | null {
  return state.prefs?.find((p) => p.memberId === memberId && p.cardId === cardId)?.kind ?? null;
}

/** Card ids this person marked with `kind`. */
export function prefCardIds(state: AppState, memberId: string, kind: CardPrefKind): Set<string> {
  return new Set((state.prefs ?? []).filter((p) => p.memberId === memberId && p.kind === kind).map((p) => p.cardId));
}

/** What tapping a button does: the same kind again clears it; the other kind replaces it. */
export function nextPref(current: CardPrefKind | null, tapped: CardPrefKind): CardPrefKind | null {
  return current === tapped ? null : tapped;
}
