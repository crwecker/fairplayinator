// Allowance pay. A card's default comes from the deck (Card.pay); parents can override
// it per family (CardState.payCents: null = default, 0 = unpaid, else weekly cents).

import { weeklyPay, type Card } from '../data/types';
import type { CardState } from '../repo/types';
import { fmtMoney } from './format';

export interface EffectivePay {
  /** Weekly dollars; 0 = unpaid. */
  weekly: number;
  source: 'default' | 'override' | 'none';
  /** Human text, e.g. "$10/week" or "$15 per time (~$9/week)". Empty when unpaid. */
  label: string;
}

export function payLabel(card: Pick<Card, 'pay' | 'expected'>): string {
  const pay = card.pay;
  if (!pay || card.expected) return '';
  if (pay.per === 'week') return `${fmtMoney(pay.amount)}/week`;
  return `${fmtMoney(pay.amount)} per time (~${fmtMoney(weeklyPay(card))}/week)`;
}

export function effectivePay(card: Card, cs?: Pick<CardState, 'payCents'> | null): EffectivePay {
  // Expected cards and Unicorn Space time are never paid, whatever an override says.
  if (card.expected || card.suit === 'unicorn') return { weekly: 0, source: 'none', label: '' };
  const cents = cs?.payCents ?? null;
  if (cents !== null) {
    if (cents === 0) return { weekly: 0, source: 'override', label: '' };
    const weekly = cents / 100;
    return { weekly, source: 'override', label: `${fmtMoney(weekly)}/week` };
  }
  const weekly = weeklyPay(card);
  return weekly > 0 ? { weekly, source: 'default', label: payLabel(card) } : { weekly: 0, source: 'none', label: '' };
}
