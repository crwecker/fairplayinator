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
let n = 0;
let repo: MockChoresRepo;

beforeEach(() => {
  const m = new Map<string, string>();
  signedIn = true;
  n = 0;
  repo = new MockChoresRepo({
    storage: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) },
    getMembers: async () => {
      if (!signedIn) throw new RepoError('unauthorized', 'Wrong passcode.');
      return members;
    },
    newId: () => `id${++n}`,
    now: () => new Date('2026-12-12T15:00:00Z'),
  });
});

const day = '2026-12-12';

describe('MockChoresRepo', () => {
  it('seeds the starter chores and requires sign-in', async () => {
    expect((await repo.getChores()).chores).toHaveLength(STARTER_CHORES.length);
    signedIn = false;
    await expect(repo.getChores()).rejects.toMatchObject({ code: 'unauthorized' });
  });

  it('lets anyone add, but only parents edit or archive', async () => {
    const id = await repo.addChore({ name: ' Paint the fence ', priceCents: 2000, note: '' }, 'kid');
    const c = (await repo.getChores()).chores.find((x) => x.id === id)!;
    expect(c).toMatchObject({ name: 'Paint the fence', createdBy: 'kid', archived: false });
    await expect(repo.updateChore(id, { name: 'Paint', priceCents: 99999, note: '' }, 'kid')).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.setChoreArchived(id, true, 'kid')).rejects.toMatchObject({ code: 'invalid' });
    await repo.updateChore(id, { name: 'Paint the fence', priceCents: 2500, note: '14+' }, 'mom');
    await repo.setChoreArchived(id, true, 'mom');
    expect((await repo.getChores()).chores.find((x) => x.id === id)).toMatchObject({ priceCents: 2500, archived: true });
    await expect(repo.addChore({ name: '', priceCents: 100, note: '' }, 'kid')).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.addChore({ name: 'Ghost', priceCents: 100, note: '' }, 'stranger')).rejects.toMatchObject({ code: 'invalid' });
  });

  it('logs at the current price, refuses archived chores, and undoes', async () => {
    const choreId = await repo.addChore({ name: 'Wash car', priceCents: 1000, note: '' }, 'mom');
    const logId = await repo.logChore({ choreId, memberId: 'kid', doneOn: day, note: '' }, 'kid');
    await repo.updateChore(choreId, { name: 'Wash car', priceCents: 1200, note: '' }, 'mom');
    const s = await repo.getChores();
    expect(s.logs[0]).toMatchObject({ id: logId, priceCents: 1000, memberId: 'kid', loggedBy: 'kid', payoutId: null });
    await repo.deleteChoreLog(logId, 'kid'); // undo by the logger
    expect((await repo.getChores()).logs).toHaveLength(0);
    await repo.setChoreArchived(choreId, true, 'mom');
    await expect(repo.logChore({ choreId, memberId: 'kid', doneOn: day, note: '' }, 'kid')).rejects.toMatchObject({ code: 'invalid' });
  });

  it('only the logger or a parent can delete, and never a paid entry', async () => {
    const choreId = await repo.addChore({ name: 'Rake', priceCents: 1500, note: '' }, 'mom');
    const a = await repo.logChore({ choreId, memberId: 'kid', doneOn: day, note: '' }, 'kid');
    await expect(repo.deleteChoreLog(a, 'sib')).rejects.toMatchObject({ code: 'invalid' });
    await repo.deleteChoreLog(a, 'mom');
    const b = await repo.logChore({ choreId, memberId: 'kid', doneOn: day, note: '' }, 'sib'); // logged for someone else
    await repo.markChoresPaid('kid', '', 'mom');
    await expect(repo.deleteChoreLog(b, 'mom')).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.deleteChoreLog(b, 'sib')).rejects.toMatchObject({ code: 'invalid' });
  });

  it('mark paid: parent only, pays the whole unpaid balance, refuses zero', async () => {
    const choreId = await repo.addChore({ name: 'Garage', priceCents: 2500, note: '' }, 'mom');
    await repo.logChore({ choreId, memberId: 'kid', doneOn: day, note: '' }, 'kid');
    await repo.logChore({ choreId, memberId: 'kid', doneOn: '2026-12-10', note: '' }, 'kid');
    await repo.logChore({ choreId, memberId: 'sib', doneOn: day, note: '' }, 'sib');
    await expect(repo.markChoresPaid('kid', '', 'kid')).rejects.toMatchObject({ code: 'invalid' });
    expect(await repo.markChoresPaid('kid', 'cash', 'mom')).toBe(5000);
    const s = await repo.getChores();
    expect(s.payouts[0]).toMatchObject({ memberId: 'kid', amountCents: 5000, paidBy: 'mom', note: 'cash' });
    expect(s.logs.filter((l) => l.memberId === 'kid').every((l) => l.payoutId === s.payouts[0].id)).toBe(true);
    expect(s.logs.find((l) => l.memberId === 'sib')?.payoutId).toBeNull();
    await expect(repo.markChoresPaid('kid', '', 'mom')).rejects.toMatchObject({ code: 'invalid' });
  });
});
