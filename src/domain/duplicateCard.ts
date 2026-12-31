// Duplicating a card: the copy is an ordinary added card (0006) that starts with everything
// the original says for this family. It has no owner, history or favorites of its own.

import type { Card } from '../data/types';
import { CPE_PARTS, type CardDetails, type CardState, type CpePart, type Repo } from '../repo/types';
import { effectiveCpe, effectiveMsc } from './cardText';
import { detailsOf } from './familyDeck';
import { effectivePay } from './pay';
import { MAX_CARD_NAME } from './validation';

const SUFFIX = ' (copy)';

/** The copy's starting details, for the form. */
export function copyDetails(card: Card): Required<CardDetails> {
  return { ...detailsOf(card), name: card.name.slice(0, MAX_CARD_NAME - SUFFIX.length).trimEnd() + SUFFIX };
}

/** What a card says beyond its details. Added cards have no deck text, so this is the text as shown. */
export interface CardContents {
  cpe: Record<CpePart, string>;
  msc: string;
  notes: string;
  /** Weekly cents; 0 = unpaid. */
  payCents: number;
  inPlay: boolean | null;
}

export const NO_CONTENTS: CardContents = {
  cpe: { conception: '', planning: '', execution: '' },
  msc: '',
  notes: '',
  payCents: 0,
  inPlay: null,
};

export function contentsOf(card: Card, cs: CardState | undefined): CardContents {
  const cpe = (part: CpePart) => effectiveCpe(card, cs, part).text;
  return {
    cpe: { conception: cpe('conception'), planning: cpe('planning'), execution: cpe('execution') },
    msc: effectiveMsc(card, cs).items.join('\n'),
    notes: cs?.notes ?? '',
    payCents: Math.round(effectivePay(card, cs).weekly * 100),
    inPlay: cs?.inPlay ?? null,
  };
}

/**
 * Adds the copy (or a new card, from NO_CONTENTS), then fills it in. Rejects only when the card itself can't be added; anything
 * that fails after that is listed in `missed`, so a retry never leaves two copies.
 */
export async function addCopy(
  repo: Repo,
  details: Required<CardDetails>,
  from: CardContents,
  by: { id: string; isParent: boolean },
): Promise<{ id: string; missed: string[] }> {
  const id = await repo.addCard(details, by.id);
  const canBePaid = !details.expected && details.suit !== 'unicorn';
  const writes: [string, () => Promise<void>][] = [];
  for (const part of CPE_PARTS) {
    if (from.cpe[part]) writes.push([part, () => repo.updateCpe(id, part, from.cpe[part], by.id)]);
  }
  if (from.msc) writes.push(['minimum standard', () => repo.updateMsc(id, from.msc, by.id)]);
  if (from.notes) writes.push(['notes', () => repo.updateNotes(id, from.notes, by.id)]);
  if (from.payCents > 0 && canBePaid && by.isParent) writes.push(['allowance', () => repo.setCardPay(id, from.payCents, by.id)]);
  if (from.inPlay !== null) writes.push(['in-play setting', () => repo.setInPlay(id, from.inPlay!, by.id)]);

  const results = await Promise.allSettled(writes.map(([, write]) => write()));
  return { id, missed: writes.filter((_, i) => results[i].status === 'rejected').map(([what]) => what) };
}
