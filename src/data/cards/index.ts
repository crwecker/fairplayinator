import type { Card, SuitId } from '../types';
import { homeCards } from './home';
import { outCards } from './out';
import { caregivingCards } from './caregiving';
import { magicCards } from './magic';
import { wildCards } from './wild';
import { unicornCards } from './unicorn';

export const cards: Card[] = [
  ...homeCards,
  ...outCards,
  ...caregivingCards,
  ...magicCards,
  ...wildCards,
  ...unicornCards,
];

export const cardsById: Record<string, Card> = Object.fromEntries(cards.map((c) => [c.id, c]));

export function cardsInSuit(suit: SuitId): Card[] {
  return cards.filter((c) => c.suit === suit);
}
