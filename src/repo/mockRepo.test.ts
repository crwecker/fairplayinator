import { beforeEach, describe, expect, it } from 'vitest';
import { MockRepo, MOCK_PASSCODE, emptyState, type KeyValueStore } from './mockRepo';
import type { AppState } from './types';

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
beforeEach(() => {
  n = 0;
  repo = new MockRepo({ storage: memStore(), seed, newId: () => `id${++n}` });
  repo.setPasscode(MOCK_PASSCODE);
});

describe('MockRepo auth', () => {
  it('verifies the demo passcode and rejects calls without it', async () => {
    expect(await repo.verifyPasscode('demo')).toBe('ok');
    expect(await repo.verifyPasscode('nope')).toBe('unauthorized');
    repo.setPasscode('nope');
    await expect(repo.getState()).rejects.toMatchObject({ code: 'unauthorized' });
  });
});

describe('MockRepo lockout', () => {
  it('locks after 10 failures in 15 minutes, then recovers', async () => {
    let t = Date.parse('2026-12-11T12:00:00Z');
    const r = new MockRepo({ storage: memStore(), seed, now: () => new Date(t) });
    for (let i = 0; i < 10; i++) expect(await r.verifyPasscode('wrong')).toBe('unauthorized');
    expect(await r.verifyPasscode('demo')).toBe('locked');
    t += 15 * 60 * 1000 + 1;
    expect(await r.verifyPasscode('demo')).toBe('ok');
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

describe('MockRepo baselines', () => {
  it('saves valid baselines and rejects totals other than 100', async () => {
    await repo.saveBaseline('dishes', [{ memberId: 'a', percent: 70 }, { memberId: 'b', percent: 30 }, { memberId: 'b', percent: 0 }].slice(0, 2), false, 'a');
    await expect(repo.saveBaseline('dishes', [{ memberId: 'a', percent: 90 }], false, 'a')).rejects.toMatchObject({ code: 'invalid' });
    await repo.saveBaseline('rides', [], false, 'a');
    const s = await repo.getState();
    expect(s.baselines.dishes.shares).toHaveLength(2);
    expect(s.baselines.dishes.isPlaceholder).toBe(false);
    expect(s.baselines.rides.shares).toEqual([]);
  });

  it('seeds only missing cards and writes nothing if any entry is invalid', async () => {
    await repo.saveBaseline('dishes', [{ memberId: 'a', percent: 100 }], false, 'a');
    await expect(
      repo.seedBaselines({ laundry: [{ memberId: 'a', percent: 100 }], rides: [{ memberId: 'a', percent: 50 }] }, 'a'),
    ).rejects.toMatchObject({ code: 'invalid' });
    expect((await repo.getState()).baselines.laundry).toBeUndefined();
    const inserted = await repo.seedBaselines({ dishes: [{ memberId: 'b', percent: 100 }], laundry: [{ memberId: 'b', percent: 100 }] }, 'a');
    expect(inserted).toBe(1);
    const s = await repo.getState();
    expect(s.baselines.dishes.shares[0].memberId).toBe('a');
    expect(s.baselines.laundry.isPlaceholder).toBe(true);
  });
});

describe('MockRepo members', () => {
  it('creates, enforces unique slots, and deletes with cleanup', async () => {
    const id = await repo.upsertMember({ name: ' Cam ', role: 'child', birthYear: 2016, slot: 'k1', color: '#333333' }, 'a');
    await expect(
      repo.upsertMember({ name: 'Dup', role: 'child', birthYear: 2016, slot: 'k1', color: '#333333' }, 'a'),
    ).rejects.toMatchObject({ code: 'invalid' });
    await repo.dealCard('dishes', id, 'a');
    await repo.saveBaseline('dishes', [{ memberId: id, percent: 50 }, { memberId: 'a', percent: 50 }], false, 'a');
    await repo.saveBaseline('laundry', [{ memberId: id, percent: 100 }], false, 'a');
    await repo.addCheckIn({ heldOn: '2026-12-06', attendees: [id, 'a'], wins: 'w', struggles: '', redeals: '', notes: '' }, 'a');
    await repo.deleteMember(id, 'a');
    const s = await repo.getState();
    expect(s.members.find((m) => m.id === id)).toBeUndefined();
    expect(s.cardStates.dishes.ownerId).toBeNull();
    expect(s.baselines.dishes).toMatchObject({ isPlaceholder: true, shares: [{ memberId: 'a', percent: 50 }] });
    expect(s.baselines.laundry).toBeUndefined();
    expect(s.checkIns[0].attendees).toEqual(['a']);
    expect(s.events[0]).toMatchObject({ kind: 'released', fromId: null });
  });

  it('first member can be created with no acting member', async () => {
    const r = new MockRepo({ storage: memStore(), seed: emptyState });
    r.setPasscode(MOCK_PASSCODE);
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
