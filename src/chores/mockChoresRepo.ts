// MOCK MODE chores: localStorage-backed, same rules as the SQL in 0003_chores.sql.
import type { Member } from '../repo/types';
import { RepoError } from '../repo/types';
import type { Chore, ChoreInput, ChoreLogInput, ChoresRepo, ChoresState } from './types';
import { STARTER_CHORES } from './starterChores';
import { validateChore, validateChoreLog } from './validation';

export const MOCK_CHORES_KEY = 'fairplayinator.chores.mock.v1';

export interface MockChoresOptions {
  storage: { getItem(key: string): string | null; setItem(key: string, value: string): void };
  /** Members of the family; must reject with RepoError('unauthorized') when not signed in. */
  getMembers: () => Promise<Member[]>;
  now?: () => Date;
  newId?: () => string;
}

export function seedChores(newId: () => string, at: string): ChoresState {
  const chores: Chore[] = STARTER_CHORES.map((c) => ({ id: newId(), ...c, archived: false, createdBy: null, createdAt: at }));
  return { chores, logs: [], payouts: [] };
}

export class MockChoresRepo implements ChoresRepo {
  private readonly o: Required<MockChoresOptions>;

  constructor(opts: MockChoresOptions) {
    this.o = { now: () => new Date(), newId: () => crypto.randomUUID(), ...opts };
  }

  async getChores(): Promise<ChoresState> {
    await this.o.getMembers();
    return structuredClone(this.load());
  }

  async addChore(input: ChoreInput, byId: string): Promise<string> {
    const id = this.o.newId();
    await this.mutate(byId, (s, at) => {
      check(validateChore(input));
      s.chores.push({ id, name: input.name.trim(), priceCents: input.priceCents, note: input.note.trim(), archived: false, createdBy: byId, createdAt: at });
    });
    return id;
  }

  async updateChore(id: string, input: ChoreInput, byId: string): Promise<void> {
    await this.mutate(byId, (s, _at, by) => {
      requireParent(by);
      check(validateChore(input));
      const c = s.chores.find((x) => x.id === id);
      if (!c) throw invalid('Unknown chore.');
      Object.assign(c, { name: input.name.trim(), priceCents: input.priceCents, note: input.note.trim() });
    });
  }

  async setChoreArchived(id: string, archived: boolean, byId: string): Promise<void> {
    await this.mutate(byId, (s, _at, by) => {
      requireParent(by);
      const c = s.chores.find((x) => x.id === id);
      if (!c) throw invalid('Unknown chore.');
      c.archived = archived;
    });
  }

  async logChore(input: ChoreLogInput, byId: string): Promise<string> {
    const id = this.o.newId();
    await this.mutate(byId, (s, at, _by, members) => {
      check(validateChoreLog(input));
      const c = s.chores.find((x) => x.id === input.choreId);
      if (!c) throw invalid('Unknown chore.');
      if (c.archived) throw invalid('That chore is archived.');
      if (!members.some((m) => m.id === input.memberId)) throw invalid('Unknown member.');
      s.logs.unshift({
        id,
        choreId: c.id,
        memberId: input.memberId,
        doneOn: input.doneOn,
        priceCents: c.priceCents,
        note: input.note.trim(),
        loggedBy: byId,
        createdAt: at,
        payoutId: null,
      });
    });
    return id;
  }

  async deleteChoreLog(logId: string, byId: string): Promise<void> {
    await this.mutate(byId, (s, _at, by) => {
      const l = s.logs.find((x) => x.id === logId);
      if (!l) throw invalid('That entry is already gone.');
      if (l.payoutId) throw invalid('Paid entries can\'t be deleted.');
      if (l.loggedBy !== by.id && by.role !== 'parent') throw invalid('Only the person who logged it or a parent can delete it.');
      s.logs = s.logs.filter((x) => x.id !== logId);
    });
  }

  async markChoresPaid(memberId: string, note: string, byId: string): Promise<number> {
    let amount = 0;
    await this.mutate(byId, (s, at, by, members) => {
      requireParent(by);
      if (!members.some((m) => m.id === memberId)) throw invalid('Unknown member.');
      if (note.length > 500) throw invalid('Keep the note under 500 characters.');
      const unpaid = s.logs.filter((l) => l.memberId === memberId && !l.payoutId);
      amount = unpaid.reduce((a, l) => a + l.priceCents, 0);
      if (amount <= 0) throw invalid('Nothing to pay.');
      const id = this.o.newId();
      s.payouts.unshift({ id, memberId, amountCents: amount, paidBy: by.id, paidAt: at, note: note.trim() });
      for (const l of unpaid) l.payoutId = id;
    });
    return amount;
  }

  private load(): ChoresState {
    const raw = this.o.storage.getItem(MOCK_CHORES_KEY);
    if (raw) {
      try {
        return JSON.parse(raw) as ChoresState;
      } catch {
        // reseed
      }
    }
    const s = seedChores(this.o.newId, this.o.now().toISOString());
    this.o.storage.setItem(MOCK_CHORES_KEY, JSON.stringify(s));
    return s;
  }

  private async mutate(byId: string, fn: (s: ChoresState, at: string, by: Member, members: Member[]) => void) {
    const members = await this.o.getMembers();
    const by = members.find((m) => m.id === byId);
    if (!by) throw invalid('Unknown member; pick who you are again.');
    const s = structuredClone(this.load());
    fn(s, this.o.now().toISOString(), by, members);
    s.logs = s.logs.slice(0, 1000);
    this.o.storage.setItem(MOCK_CHORES_KEY, JSON.stringify(s));
  }
}

function invalid(message: string) {
  return new RepoError('invalid', message);
}

function check(err: string | null) {
  if (err) throw invalid(err);
}

function requireParent(by: Member) {
  if (by.role !== 'parent') throw invalid('Only a parent can do that.');
}
