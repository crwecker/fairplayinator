import { beforeEach, describe, expect, it } from 'vitest';
import { cardsById } from '../data/cards';
import { DEMO_FAMILY, DEMO_PASSPHRASE, MockRepo, emptyState } from '../repo/mockRepo';
import { RepoError } from '../repo/types';
import { addCopy, contentsOf, copyDetails } from './duplicateCard';
import { familyCard } from './familyDeck';
import { effectivePay } from './pay';
import { validateCardDetails } from './validation';

const parent = { id: 'a', isParent: true };
let repo: MockRepo;

beforeEach(async () => {
  const s = emptyState();
  s.members = [
    { id: 'a', name: 'A', role: 'parent', birthYear: null, slot: null, color: '#111111', createdAt: '' },
    { id: 'b', name: 'B', role: 'teen', birthYear: 2010, slot: null, color: '#222222', createdAt: '' },
  ];
  const m = new Map<string, string>();
  repo = new MockRepo({ storage: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }, seed: () => s });
  const res = await repo.familyLogin(DEMO_FAMILY, DEMO_PASSPHRASE);
  if (!res.ok) throw new Error('login failed');
  repo.setCredential({ kind: 'session', token: res.session, channel: res.channel });
});

/** Copies a card as the page does; returns both cards with their states. */
async function copy(cardId: string, by = parent) {
  const before = (await repo.getState()).cardStates[cardId];
  const card = familyCard(cardId, before)!;
  const { id, missed } = await addCopy(repo, copyDetails(card), contentsOf(card, before), by);
  const { cardStates } = await repo.getState();
  expect(cardStates[cardId]).toEqual(before); // the original never changes
  return { id, missed, source: card, card: familyCard(id, cardStates[id])!, cs: cardStates[id], before };
}

describe('duplicating a card', () => {
  it('copies what an untouched built-in card says', async () => {
    const { card, cs, source, missed } = await copy('dishes');
    expect(missed).toEqual([]);
    expect(card).toMatchObject({ name: `${source.name} (copy)`, suit: source.suit, hoursPerWeek: source.hoursPerWeek, custom: true });
    const from = contentsOf(source, undefined);
    expect(from.cpe.conception).not.toBe('');
    expect(contentsOf(card, cs)).toEqual(from);
  });

  it('copies the family edits, but not the owner', async () => {
    await repo.setCardDetails('dishes', { happyHand: false, hoursPerWeek: 3 }, false, 'a');
    await repo.updateCpe('dishes', 'planning', 'Our plan', 'a');
    await repo.updateMsc('dishes', 'One\nTwo', 'a');
    await repo.updateNotes('dishes', 'Soap is under the sink', 'a');
    await repo.setCardPay('dishes', 750, 'a');
    await repo.dealCard('dishes', 'b', 'a');
    const { card, cs } = await copy('dishes');
    expect(card).toMatchObject({ happyHand: false, hoursPerWeek: 3 });
    expect(cs).toMatchObject({ planning: 'Our plan', agreedMsc: 'One\nTwo', notes: 'Soap is under the sink', payCents: 750, ownerId: null });
  });

  it('copies a copy, and keeps an activated wild card active', async () => {
    const wild = Object.values(cardsById).find((c) => c.suit === 'wild')!;
    await repo.setInPlay(wild.id, true, 'a');
    const first = await copy(wild.id);
    expect(first.cs.inPlay).toBe(true);
    const second = await copy(first.id);
    expect(contentsOf(second.card, second.cs)).toEqual(contentsOf(first.card, first.cs));
  });

  it('turns built-in per-time pay into the same weekly allowance', async () => {
    const perTime = Object.values(cardsById).find((c) => c.pay && c.pay.per !== 'week')!;
    const { card, cs } = await copy(perTime.id);
    expect(effectivePay(card, cs).weekly).toBeCloseTo(effectivePay(perTime).weekly, 2);
  });

  it('leaves the allowance out for non-parents and unpaid kinds of card', async () => {
    await repo.setCardPay('dishes', 750, 'a');
    const teen = await copy('dishes', { id: 'b', isParent: false });
    expect(teen.missed).toEqual([]);
    expect(teen.cs.payCents).toBeNull();
    const { cardStates } = await repo.getState();
    const dishes = familyCard('dishes', cardStates.dishes)!;
    const { id } = await addCopy(repo, { ...copyDetails(dishes), expected: true }, contentsOf(dishes, cardStates.dishes), parent);
    expect((await repo.getState()).cardStates[id].payCents).toBeNull();
  });

  it('keeps the copy and says what is missing when a later save fails', async () => {
    repo.updateMsc = () => Promise.reject(new RepoError('network', 'offline'));
    const { missed, cs } = await copy('dishes');
    expect(missed).toEqual(['minimum standard']);
    expect(cs.conception).not.toBe('');
    expect(Object.values((await repo.getState()).cardStates).filter((c) => c.custom)).toHaveLength(1);
  });

  it('fits the longest card name', () => {
    const d = copyDetails({ ...cardsById.dishes, name: 'x'.repeat(80) });
    expect(d.name).toHaveLength(80);
    expect(d.name.endsWith(' (copy)')).toBe(true);
    expect(validateCardDetails(d, true)).toBeNull();
  });
});
