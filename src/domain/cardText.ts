// What a card's CPE and minimum standard say for this family: their own wording when
// they've edited it, otherwise the deck's text.

import type { Card } from '../data/types';
import type { CardState, CpePart } from '../repo/types';

export interface CpeText {
  text: string;
  /** True when the family replaced the deck's text. */
  edited: boolean;
}

export function effectiveCpe(card: Pick<Card, CpePart>, cs: Partial<CardState> | undefined, part: CpePart): CpeText {
  const own = cs?.[part]?.trim();
  return own ? { text: own, edited: true } : { text: card[part], edited: false };
}

export interface MscText {
  /** One checkable statement per entry. */
  items: string[];
  edited: boolean;
}

export function effectiveMsc(card: Pick<Card, 'mscExamples'>, cs: Partial<CardState> | undefined): MscText {
  const own = mscLines(cs?.agreedMsc ?? '');
  return own.length > 0 ? { items: own, edited: true } : { items: card.mscExamples, edited: false };
}

/** Splits typed text into points: one per line, dropping blank lines and typed bullets. */
export function mscLines(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim().replace(/^[-*\u2022]\s+/, ''))
    .filter((l) => l !== '');
}

/** What to store for an edit: '' (use the deck's text) when it is blank or unchanged from the deck. */
export function textToStore(draft: string, deckText: string): string {
  const t = draft.trim();
  return t === deckText.trim() ? '' : t;
}
