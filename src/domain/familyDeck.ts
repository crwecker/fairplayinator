// The deck as one family sees it: the built-in cards with the family's changes applied,
// plus the cards they added. Pages use this (via useApp), never src/data/cards directly.

import { cards as deck, cardsById as deckById } from '../data/cards';
import type { Card } from '../data/types';
import type { CardDetails, CardState } from '../repo/types';
import { SUITS } from './suits';
import { DETAIL_KEYS } from './validation';

const SUIT_ORDER = Object.fromEntries(SUITS.map((s, i) => [s.id, i]));

/** Every editable field of a card, as stored. */
export function detailsOf(card: Card): Required<CardDetails> {
  return {
    name: card.name,
    summary: card.summary,
    suit: card.suit,
    hoursPerWeek: card.hoursPerWeek,
    frequency: card.frequency,
    dailyGrind: card.dailyGrind,
    happyHand: !!card.happyHand,
    expected: !!card.expected,
    minOwnerAge: card.minOwnerAge,
    minHelperAge: card.minHelperAge ?? null,
  };
}

/** Only the fields that differ from the built-in card; {} when nothing does. */
export function changedDetails(original: Card, next: Required<CardDetails>): CardDetails {
  const was = detailsOf(original);
  return Object.fromEntries(DETAIL_KEYS.filter((k) => next[k] !== was[k]).map((k) => [k, next[k]]));
}

function applyDetails(card: Card, details: CardDetails | null | undefined): Card {
  if (!details) return card;
  const { minHelperAge, ...rest } = details;
  return { ...card, ...rest, ...(minHelperAge === undefined ? {} : { minHelperAge: minHelperAge ?? undefined }) };
}

/** An added card before its details: no built-in CPE, standard or tips. */
function blankCard(id: string): Card {
  return {
    id,
    name: 'Untitled card',
    suit: 'home',
    summary: '',
    hoursPerWeek: 0,
    frequency: 'weekly',
    dailyGrind: false,
    conception: '',
    planning: '',
    execution: '',
    mscExamples: [],
    implementation: [],
    minOwnerAge: 18,
    custom: true,
  };
}

/** One card as the family sees it, or null when there is no such card. */
export function familyCard(id: string, cs: Pick<CardState, 'custom' | 'details'> | undefined): Card | null {
  const base = deckById[id] ?? (cs?.custom ? blankCard(id) : null);
  return base && applyDetails(base, cs?.details);
}

/** All cards, grouped by suit; added cards come after the built-in ones, by name. */
export function familyDeck(cardStates: Record<string, CardState>): Card[] {
  const added = Object.values(cardStates)
    .filter((cs) => cs.custom && !deckById[cs.cardId])
    .map((cs) => familyCard(cs.cardId, cs)!)
    .sort((a, b) => a.name.localeCompare(b.name));
  return [...deck.map((c) => applyDetails(c, cardStates[c.id]?.details)), ...added].sort((a, b) => SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit]);
}
