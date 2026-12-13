import { beforeEach, describe, expect, it } from 'vitest';
import type { Member } from '../repo/types';
import { RepoError } from '../repo/types';
import { MockChoresRepo } from './mockChoresRepo';
import { STARTER_CHORES } from './starterChores';

const members: Member[] = [
  { id: 'mom', name: 'Mom', role: 'parent', birthYear: null, slot: 'p1', color: '#111111', createdAt: '' },
  { id: 'kid', name: 'Kid', role: 'teen', birthYear: 2010, slot: 't1', color: '#222222', createdAt: '' },
  { id: 'sib', name: 'Sib', role: 'child', birthYear: 2015, slot: 'k1', color: '#333333', createdAt: '' },
];

let signedIn = true;
const removed = new Set<string>();
let n = 0;
let repo: MockChoresRepo;

beforeEach(() => {
  const m = new Map<string, string>();
  signedIn = true;
  removed.clear();
  n = 0;
  repo = new MockChoresRepo({
    storage: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) },
    getMembers: async () => {
      if (!signedIn) throw new RepoError('unauthorized', 'Wrong passcode.');
      return members.filter((m) => !removed.has(m.id));
    },
    newId: () => `id${++n}`,
    now: () => new Date('2026-12-12T15:00:00Z'),
  });
});

const day = '2026-12-12';
const WEEK = '2026-12-07';

describe('MockChoresRepo', () => {
  it('seeds the starter chores and requires sign-in', async () => {
    expect((await repo.getChores(WEEK)).chores).toHaveLength(STARTER_CHORES.length);
    signedIn = false;
    await expect(repo.getChores(WEEK)).rejects.toMatchObject({ code: 'unauthorized' });
  });

  it('lets anyone add, but only parents edit or archive', async () => {
    const id = await repo.addChore({ name: ' Paint the fence ', priceCents: 2000, note: '' }, 'kid');
    const c = (await repo.getChores(WEEK)).chores.find((x) => x.id === id)!;
    expect(c).toMatchObject({ name: 'Paint the fence', createdBy: 'kid', archived: false });
    await expect(repo.updateChore(id, { name: 'Paint', priceCents: 99999, note: '' }, 'kid')).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.setChoreArchived(id, true, 'kid')).rejects.toMatchObject({ code: 'invalid' });
    await repo.updateChore(id, { name: 'Paint the fence', priceCents: 2500, note: '14+' }, 'mom');
    await repo.setChoreArchived(id, true, 'mom');
    expect((await repo.getChores(WEEK)).chores.find((x) => x.id === id)).toMatchObject({ priceCents: 2500, archived: true });
    await expect(repo.addChore({ name: '', priceCents: 100, note: '' }, 'kid')).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.addChore({ name: 'Ghost', priceCents: 100, note: '' }, 'stranger')).rejects.toMatchObject({ code: 'invalid' });
  });

  it('logs at the current price, refuses archived chores, and undoes', async () => {
    const choreId = await repo.addChore({ name: 'Wash car', priceCents: 1000, note: '' }, 'mom');
    const logId = await repo.logChore({ choreId, memberId: 'kid', doneOn: day, note: '' }, 'kid');
    await repo.updateChore(choreId, { name: 'Wash car', priceCents: 1200, note: '' }, 'mom');
    const s = await repo.getChores(WEEK);
    expect(s.logs[0]).toMatchObject({ id: logId, priceCents: 1000, memberId: 'kid', loggedBy: 'kid', payoutId: null });
    await repo.deleteChoreLog(logId, 'kid'); // undo by the logger
    expect((await repo.getChores(WEEK)).logs).toHaveLength(0);
    await repo.setChoreArchived(choreId, true, 'mom');
    await expect(repo.logChore({ choreId, memberId: 'kid', doneOn: day, note: '' }, 'kid')).rejects.toMatchObject({ code: 'invalid' });
  });

  it('only the logger or a parent can delete, and never a paid entry', async () => {
    const choreId = await repo.addChore({ name: 'Rake', priceCents: 1500, note: '' }, 'mom');
    const a = await repo.logChore({ choreId, memberId: 'kid', doneOn: day, note: '' }, 'kid');
    await expect(repo.deleteChoreLog(a, 'sib')).rejects.toMatchObject({ code: 'invalid' });
    await repo.deleteChoreLog(a, 'mom');
    const b = await repo.logChore({ choreId, memberId: 'kid', doneOn: day, note: '' }, 'sib'); // logged for someone else
    await repo.markChoresPaid('kid', 1500, '', 'mom');
    await expect(repo.deleteChoreLog(b, 'mom')).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.deleteChoreLog(b, 'sib')).rejects.toMatchObject({ code: 'invalid' });
  });

  it('mark paid: parent only, pays the whole unpaid balance, refuses zero', async () => {
    const choreId = await repo.addChore({ name: 'Garage', priceCents: 2500, note: '' }, 'mom');
    await repo.logChore({ choreId, memberId: 'kid', doneOn: day, note: '' }, 'kid');
    await repo.logChore({ choreId, memberId: 'kid', doneOn: '2026-12-10', note: '' }, 'kid');
    await repo.logChore({ choreId, memberId: 'sib', doneOn: day, note: '' }, 'sib');
    await expect(repo.markChoresPaid('kid', 5000, '', 'kid')).rejects.toMatchObject({ code: 'invalid' });
    const before = await repo.getChores(WEEK);
    expect(before.totals.find((t) => t.memberId === 'kid')).toMatchObject({ unpaidCents: 5000, thisWeekCents: 5000, unpaidCount: 2 });
    // The parent saw an old balance: refused, nothing written.
    await expect(repo.markChoresPaid('kid', 2500, '', 'mom')).rejects.toThrow('Balance changed, check again.');
    expect((await repo.getChores(WEEK)).payouts).toHaveLength(0);
    expect(await repo.markChoresPaid('kid', 5000, 'cash', 'mom')).toBe(5000);
    const s = await repo.getChores(WEEK);
    expect(s.payouts[0]).toMatchObject({ memberId: 'kid', amountCents: 5000, paidBy: 'mom', note: 'cash' });
    expect(s.logs.filter((l) => l.memberId === 'kid').every((l) => l.payoutId === s.payouts[0].id)).toBe(true);
    expect(s.logs.find((l) => l.memberId === 'sib')?.payoutId).toBeNull();
    await expect(repo.markChoresPaid('kid', 0, '', 'mom')).rejects.toMatchObject({ code: 'invalid' });
    expect((await repo.getChores(WEEK)).totals.find((t) => t.memberId === 'kid')).toMatchObject({ unpaidCents: 0, paidCents: 5000 });
  });

  it('deleting a chore (archive) keeps its logs and totals; restoring brings it back', async () => {
    const choreId = await repo.addChore({ name: 'Wash car', priceCents: 1000, note: '' }, 'mom');
    await repo.logChore({ choreId, memberId: 'kid', doneOn: day, note: '' }, 'kid');
    await expect(repo.setChoreArchived(choreId, true, 'kid')).rejects.toMatchObject({ code: 'invalid' });
    await repo.setChoreArchived(choreId, true, 'mom');
    let s = await repo.getChores(WEEK);
    expect(s.chores.find((c) => c.id === choreId)?.archived).toBe(true);
    expect(s.logs.filter((l) => l.choreId === choreId)).toHaveLength(1);
    expect(s.totals.find((t) => t.memberId === 'kid')?.unpaidCents).toBe(1000);
    await repo.setChoreArchived(choreId, false, 'mom');
    s = await repo.getChores(WEEK);
    expect(s.chores.find((c) => c.id === choreId)?.archived).toBe(false);
  });

  it('refuses $0 chores', async () => {
    await expect(repo.addChore({ name: 'Free', priceCents: 0, note: '' }, 'mom')).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.addChore({ name: 'Cheap', priceCents: 99, note: '' }, 'mom')).rejects.toMatchObject({ code: 'invalid' });
    await repo.addChore({ name: 'Cheap', priceCents: 100, note: '' }, 'mom');
  });

  it('sorts chores like SQL and keeps every log (no trimming in storage)', async () => {
    await repo.addChore({ name: 'Aaa', priceCents: 2500, note: '' }, 'mom');
    const s = await repo.getChores(WEEK);
    const prices = s.chores.map((c) => c.priceCents);
    expect(prices).toEqual([...prices].sort((a, b) => b - a));
    expect(s.chores.slice(0, 2).map((c) => c.name)).toEqual(['Aaa', 'Clean out the garage']);
    const choreId = s.chores[0].id;
    for (let i = 0; i < 1005; i++) await repo.logChore({ choreId, memberId: 'kid', doneOn: day, note: '' }, 'kid');
    const after = await repo.getChores(WEEK);
    expect(after.logs).toHaveLength(1000); // display window
    expect(after.totals.find((t) => t.memberId === 'kid')?.logCount).toBe(1005); // totals cover all
  });

  it('keeps chore history for removed members as "Someone" (null)', async () => {
    const choreId = await repo.addChore({ name: 'Rake', priceCents: 1500, note: '' }, 'mom');
    await repo.logChore({ choreId, memberId: 'sib', doneOn: day, note: '' }, 'sib');
    removed.add('sib');
    const s = await repo.getChores(WEEK);
    expect(s.logs[0]).toMatchObject({ memberId: null, loggedBy: null, priceCents: 1500 });
    expect(s.totals.some((t) => t.memberId === 'sib')).toBe(false);
  });
});
