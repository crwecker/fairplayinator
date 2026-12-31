import { beforeEach, describe, expect, it } from 'vitest';
import { DEMO_FAMILY, DEMO_PASSPHRASE, MockRepo, emptyState, type KeyValueStore } from './mockRepo';
import { MockChoresRepo, mockChoresKey } from '../chores/mockChoresRepo';
import { handOf, ownershipLedger, potentialAllowance } from '../domain/accounting';
import { familyDeck } from '../domain/familyDeck';
import type { AppState, NewFamilyInput } from './types';

function memStore(): KeyValueStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

function seed(): AppState {
  const s = emptyState();
  s.members = [
    { id: 'a', name: 'A', role: 'parent', birthYear: null, slot: 'p1', color: '#111111', createdAt: '' },
    { id: 'b', name: 'B', role: 'teen', birthYear: 2010, slot: 't1', color: '#222222', createdAt: '' },
  ];
  return s;
}

let n = 0;
let repo: MockRepo;

/** Sign a repo in to a family; returns the session token. */
async function signIn(r: MockRepo, family = DEMO_FAMILY, pass = DEMO_PASSPHRASE): Promise<string> {
  const res = await r.familyLogin(family, pass);
  if (!res.ok) throw new Error(`login failed: ${res.error}`);
  r.setCredential({ kind: 'session', token: res.session, channel: res.channel });
  return res.session;
}

const newFamily = (name: string, extra: Partial<NewFamilyInput> = {}): NewFamilyInput => ({
  name,
  passphrase: 'a long passphrase',
  members: [{ name: 'Pat', role: 'parent', birthYear: null, color: '#123456' }],
  ...extra,
});

beforeEach(async () => {
  n = 0;
  repo = new MockRepo({ storage: memStore(), seed, newId: () => `id${++n}` });
  await signIn(repo);
});

describe('MockRepo family sign-in', () => {
  it('signs in to the demo family (name is case- and space-insensitive)', async () => {
    const r = new MockRepo({ storage: memStore(), seed });
    expect(await r.authMode()).toBe('family');
    await expect(r.getState()).rejects.toMatchObject({ code: 'unauthorized' });
    await signIn(r, '  demo ', DEMO_PASSPHRASE);
    const s = await r.getState();
    expect(s.members.map((m) => m.id)).toEqual(['a', 'b']);
    expect(s.family?.name).toBe(DEMO_FAMILY);
  });

  it('gives the same generic error for a wrong passphrase and an unknown family', async () => {
    expect(await repo.familyLogin(DEMO_FAMILY, 'nope')).toEqual({ ok: false, error: 'unauthorized' });
    expect(await repo.familyLogin('No such family', 'nope')).toEqual({ ok: false, error: 'unauthorized' });
  });

  it('locks a family name after 10 failures in 15 minutes, then recovers', async () => {
    let t = Date.parse('2026-12-11T12:00:00Z');
    const r = new MockRepo({ storage: memStore(), seed, now: () => new Date(t) });
    for (let i = 0; i < 10; i++) expect((await r.familyLogin(DEMO_FAMILY, 'wrong')).ok).toBe(false);
    expect(await r.familyLogin(DEMO_FAMILY, DEMO_PASSPHRASE)).toEqual({ ok: false, error: 'locked' });
    t += 15 * 60 * 1000 + 1;
    expect((await r.familyLogin(DEMO_FAMILY, DEMO_PASSPHRASE)).ok).toBe(true);
  });

  it('logout and unknown tokens end the session', async () => {
    const token = await signIn(repo);
    await repo.logout();
    await expect(repo.getState()).rejects.toMatchObject({ code: 'unauthorized' });
    repo.setCredential({ kind: 'session', token: 'f'.repeat(64), channel: null });
    await expect(repo.getState()).rejects.toMatchObject({ code: 'unauthorized' });
    repo.setCredential({ kind: 'session', token, channel: null });
    await expect(repo.getState()).rejects.toMatchObject({ code: 'unauthorized' });
  });
});

describe('MockRepo start a family', () => {
  it('validates: parent required, passphrase length, name taken ignoring case', async () => {
    const noParent = await repo.createFamily(newFamily('Kids only', { members: [{ name: 'Sam', role: 'teen', birthYear: 2011, color: '#123456' }] }));
    expect(noParent).toMatchObject({ ok: false, error: 'invalid', message: 'Add at least one parent.' });
    expect(await repo.createFamily(newFamily('Short', { passphrase: 'short' }))).toMatchObject({ ok: false, error: 'invalid' });
    expect(await repo.createFamily(newFamily('  dEMO  '))).toMatchObject({ ok: false, message: 'That family name is taken.' });
  });

  it('rate limits family creation (5 attempts an hour)', async () => {
    const results = [];
    for (let i = 0; i < 6; i++) results.push((await repo.createFamily(newFamily(`Fam ${i}`))).ok);
    expect(results).toEqual([true, true, true, true, true, false]);
  });

  it('keeps families apart, including chores', async () => {
    const storage = memStore();
    const r = new MockRepo({ storage, seed });
    const chores = new MockChoresRepo({ storage, getMembers: async () => (await r.getState()).members, storageKey: () => mockChoresKey(r.familyId()) });
    await signIn(r);
    await r.dealCard('dishes', 'a', 'a');
    const demoChores = await chores.getChores('2026-12-07');
    await chores.logChore({ choreId: demoChores.chores[0].id, memberId: 'a', doneOn: '2026-12-08', note: '' }, 'a');

    const created = await r.createFamily(newFamily('Second'));
    if (!created.ok) throw new Error(created.message);
    r.setCredential({ kind: 'session', token: created.session, channel: created.channel });
    const s2 = await r.getState();
    expect(s2.family?.name).toBe('Second');
    expect(s2.members.map((m) => m.name)).toEqual(['Pat']);
    expect(s2.cardStates).toEqual({});
    const c2 = await chores.getChores('2026-12-07');
    expect(c2.logs).toEqual([]);
    expect(c2.chores.length).toBe(18);
    // The demo family's people can't act in the second family.
    await expect(r.dealCard('laundry', 'a', 'a')).rejects.toMatchObject({ code: 'invalid' });
    await expect(chores.logChore({ choreId: c2.chores[0].id, memberId: 'a', doneOn: '2026-12-08', note: '' }, 'a')).rejects.toMatchObject({ code: 'invalid' });

    await signIn(r);
    expect((await r.getState()).cardStates.dishes.ownerId).toBe('a');
    expect((await chores.getChores('2026-12-07')).logs).toHaveLength(1);
  });
});

describe('MockRepo prefs scoping', () => {
  it('keeps prefs per person and per family', async () => {
    await repo.setCardPref('a', 'dishes', 'favorite');
    await repo.setCardPref('b', 'laundry', 'hidden');
    let prefs = (await repo.getState()).prefs ?? [];
    expect(prefs.filter((p) => p.memberId === 'a')).toEqual([{ memberId: 'a', cardId: 'dishes', kind: 'favorite' }]);
    expect(prefs.filter((p) => p.memberId === 'b')).toEqual([{ memberId: 'b', cardId: 'laundry', kind: 'hidden' }]);

    const created = await repo.createFamily(newFamily('Other family'));
    if (!created.ok) throw new Error(created.message);
    repo.setCredential({ kind: 'session', token: created.session, channel: created.channel });
    expect((await repo.getState()).prefs).toEqual([]);
    // Another family's member ids mean nothing here.
    await expect(repo.setCardPref('a', 'dishes', 'hidden')).rejects.toMatchObject({ code: 'invalid' });

    await signIn(repo);
    prefs = (await repo.getState()).prefs ?? [];
    expect(prefs).toHaveLength(2);
  });
});

describe('MockRepo prefs and soft delete', () => {
  it('sets one pref per card per person and soft-deletes/restores cards', async () => {
    await repo.setCardPref('a', 'dishes', 'favorite');
    await repo.setCardPref('a', 'dishes', 'hidden');
    await repo.setCardPref('b', 'dishes', 'favorite');
    const prefs = [...((await repo.getState()).prefs ?? [])].sort((x, y) => x.memberId.localeCompare(y.memberId));
    expect(prefs).toEqual([
      { memberId: 'a', cardId: 'dishes', kind: 'hidden' },
      { memberId: 'b', cardId: 'dishes', kind: 'favorite' },
    ]);
    await repo.setCardPref('a', 'dishes', null);
    expect((await repo.getState()).prefs).toEqual([{ memberId: 'b', cardId: 'dishes', kind: 'favorite' }]);

    await repo.dealCard('dishes', 'b', 'a');
    await repo.deleteCard('dishes', 'a');
    let s = await repo.getState();
    expect(s.cardStates.dishes).toMatchObject({ ownerId: 'b', deletedBy: 'a' });
    expect(s.cardStates.dishes.deletedAt).toBeTruthy();
    await repo.restoreCard('dishes', 'b');
    s = await repo.getState();
    expect(s.cardStates.dishes).toMatchObject({ ownerId: 'b', deletedAt: null });
    expect(s.events.slice(0, 2).map((e) => e.kind)).toEqual(['restored', 'deleted']);
  });
});

describe('MockRepo take / deal / release', () => {
  it('logs taken, dealt and released events with from/to', async () => {
    await repo.dealCard('dishes', 'a', 'a');
    await repo.dealCard('dishes', 'b', 'a');
    await repo.releaseCard('dishes', 'b');
    const s = await repo.getState();
    expect(s.cardStates.dishes.ownerId).toBeNull();
    expect(s.events.map((e) => e.kind)).toEqual(['released', 'dealt', 'taken']);
    expect(s.events[1]).toMatchObject({ fromId: 'a', toId: 'b', byId: 'a' });
    expect(s.events[0]).toMatchObject({ fromId: 'b', toId: null });
  });

  it('treats dealing to the current owner and releasing an unowned card as no-ops', async () => {
    await repo.dealCard('dishes', 'a', 'a');
    await repo.dealCard('dishes', 'a', 'b');
    await repo.releaseCard('laundry', 'a');
    expect((await repo.getState()).events).toHaveLength(1);
  });

  it('rejects unknown members and bad card ids', async () => {
    await expect(repo.dealCard('dishes', 'zz', 'a')).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.dealCard('Bad Id', 'a', 'a')).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.dealCard('dishes', 'a', 'ghost')).rejects.toMatchObject({ code: 'invalid' });
  });

  it('refuses to deal an expected personal card', async () => {
    await expect(repo.dealCard('own-room', 'b', 'a')).rejects.toMatchObject({ code: 'invalid' });
  });
});

describe('MockRepo members', () => {
  it('creates, enforces unique slots, and deletes with cleanup', async () => {
    const id = await repo.upsertMember({ name: ' Cam ', role: 'child', birthYear: 2016, slot: 'k1', color: '#333333' }, 'a');
    await expect(
      repo.upsertMember({ name: 'Dup', role: 'child', birthYear: 2016, slot: 'k1', color: '#333333' }, 'a'),
    ).rejects.toMatchObject({ code: 'invalid' });
    await repo.dealCard('dishes', id, 'a');
    await repo.addCheckIn({ heldOn: '2026-12-06', attendees: [id, 'a'], wins: 'w', struggles: '', redeals: '', notes: '' }, 'a');
    await repo.deleteMember(id, 'a');
    const s = await repo.getState();
    expect(s.members.find((m) => m.id === id)).toBeUndefined();
    expect(s.cardStates.dishes.ownerId).toBeNull();
    expect(s.checkIns[0].attendees).toEqual(['a']);
    expect(s.events[0]).toMatchObject({ kind: 'released', fromId: null });
  });

  it('first member can be created with no acting member', async () => {
    const r = new MockRepo({ storage: memStore(), seed: emptyState });
    await signIn(r);
    const id = await r.upsertMember({ name: 'First', role: 'parent', birthYear: null, slot: null, color: '#444444' }, null);
    expect((await r.getState()).members[0].id).toBe(id);
  });
});

describe('MockRepo card pay', () => {
  it('lets parents set, zero and reset pay; refuses kids and bad amounts', async () => {
    await repo.setCardPay('dishes', 1250, 'a');
    expect((await repo.getState()).cardStates.dishes.payCents).toBe(1250);
    await repo.setCardPay('dishes', 0, 'a');
    expect((await repo.getState()).cardStates.dishes.payCents).toBe(0);
    await repo.setCardPay('dishes', null, 'a');
    expect((await repo.getState()).cardStates.dishes.payCents).toBeNull();
    await expect(repo.setCardPay('dishes', 500, 'b')).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.setCardPay('dishes', 100001, 'a')).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.setCardPay('dishes', 1.5, 'a')).rejects.toMatchObject({ code: 'invalid' });
    expect((await repo.getState()).events.filter((e) => e.kind === 'pay-updated')).toHaveLength(3);
  });
});

describe('MockRepo card text', () => {
  it('edits one CPE part at a time, logs it, and resets with blank text', async () => {
    await repo.updateCpe('dishes', 'planning', '  our plan ', 'a');
    await repo.updateCpe('dishes', 'execution', 'our way', 'b');
    let s = await repo.getState();
    expect(s.cardStates.dishes).toMatchObject({ planning: 'our plan', execution: 'our way', updatedBy: 'b' });
    expect(s.cardStates.dishes.conception ?? null).toBeNull();
    expect(s.events.map((e) => e.kind)).toEqual(['cpe-updated', 'cpe-updated']);
    await repo.updateCpe('dishes', 'planning', '', 'a');
    s = await repo.getState();
    expect(s.cardStates.dishes).toMatchObject({ planning: null, execution: 'our way' });
  });

  it('rejects unknown parts, long text and unknown people', async () => {
    await expect(repo.updateCpe('dishes', 'notes' as 'planning', 'x', 'a')).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.updateCpe('dishes', 'planning', 'x'.repeat(4001), 'a')).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.updateCpe('dishes', 'planning', 'x', 'zz')).rejects.toMatchObject({ code: 'invalid' });
  });
});

describe('MockRepo added cards and card details', () => {
  const details = {
    name: 'Feed the axolotl', summary: '', suit: 'home', hoursPerWeek: 2, frequency: 'daily',
    dailyGrind: true, happyHand: false, expected: false, minOwnerAge: 8, minHelperAge: null,
  } as const;

  it('adds a card that can be dealt, counted, paid, deleted and restored', async () => {
    const id = await repo.addCard(details, 'a');
    await repo.dealCard(id, 'b', 'a');
    await repo.setCardPay(id, 500, 'a');
    let s = await repo.getState();
    const deck = familyDeck(s.cardStates);
    expect(handOf(deck, s, 'b').map((c) => c.name)).toEqual(['Feed the axolotl']);
    expect(ownershipLedger(deck, s).byMember.b).toBe(2);
    expect(potentialAllowance(deck, s).byKid.b.total).toBe(5);
    await repo.deleteCard(id, 'a');
    s = await repo.getState();
    expect(handOf(familyDeck(s.cardStates), s, 'b')).toEqual([]);
    await repo.restoreCard(id, 'a');
    s = await repo.getState();
    expect(handOf(familyDeck(s.cardStates), s, 'b')).toHaveLength(1);
    await expect(repo.setCardDetails(id, {}, false, 'a')).rejects.toMatchObject({ code: 'invalid' });
  });

  it('edits tags, resets to the deck, and refuses bad input', async () => {
    await repo.setCardDetails('dishes', { happyHand: false }, false, 'b');
    expect((await repo.getState()).cardStates.dishes.details).toEqual({ happyHand: false });
    await repo.setCardDetails('dishes', {}, false, 'b');
    expect((await repo.getState()).cardStates.dishes.details).toBeNull();
    await expect(repo.setCardDetails('dishes', { hoursPerWeek: -1 }, false, 'b')).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.addCard({ ...details, name: ' ' }, 'a')).rejects.toMatchObject({ code: 'invalid' });
  });

  it('releases the owner when a card becomes expected, and then refuses to deal it', async () => {
    await repo.dealCard('dishes', 'b', 'a');
    await repo.setCardDetails('dishes', { expected: true }, true, 'a');
    const s = await repo.getState();
    expect(s.cardStates.dishes).toMatchObject({ ownerId: null, ownedSince: null });
    expect(s.events[0]).toMatchObject({ kind: 'released', fromId: 'b', byId: 'a' });
    await expect(repo.dealCard('dishes', 'b', 'a')).rejects.toMatchObject({ code: 'invalid' });
  });
});
