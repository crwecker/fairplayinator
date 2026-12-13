// Chores over Supabase RPC (0003_chores.sql). Reuses the main SupabaseRepo's client,
// credential (session or legacy passcode) and realtime "changed" ping.
import { RepoError } from '../repo/types';
import type { SupabaseRepo } from '../repo/supabaseRepo';
import { ChoresUnavailableError, type ChoreInput, type ChoreLogInput, type ChoresRepo, type ChoresState } from './types';

interface Result {
  ok: boolean;
  error?: 'unauthorized' | 'locked' | 'invalid';
  message?: string;
  state?: ChoresState;
  id?: string;
  amountCents?: number;
}

export class SupabaseChoresRepo implements ChoresRepo {
  constructor(private readonly base: SupabaseRepo) {}

  async getChores(weekStart: string): Promise<ChoresState> {
    return (await this.call('fp_get_chores', { p_week_start: weekStart }, false)).state as ChoresState;
  }

  async addChore(input: ChoreInput, byId: string) {
    const r = await this.call('fp_add_chore', { p_name: input.name, p_price_cents: input.priceCents, p_note: input.note, p_by_id: byId });
    return r.id as string;
  }

  async updateChore(id: string, input: ChoreInput, byId: string) {
    await this.call('fp_update_chore', { p_id: id, p_name: input.name, p_price_cents: input.priceCents, p_note: input.note, p_by_id: byId });
  }

  async setChoreArchived(id: string, archived: boolean, byId: string) {
    await this.call('fp_set_chore_archived', { p_id: id, p_archived: archived, p_by_id: byId });
  }

  async logChore(input: ChoreLogInput, byId: string) {
    const r = await this.call('fp_log_chore', {
      p_chore_id: input.choreId,
      p_member_id: input.memberId,
      p_done_on: input.doneOn,
      p_note: input.note,
      p_by_id: byId,
    });
    return r.id as string;
  }

  async deleteChoreLog(logId: string, byId: string) {
    await this.call('fp_delete_chore_log', { p_log_id: logId, p_by_id: byId });
  }

  async markChoresPaid(memberId: string, expectedCents: number, note: string, byId: string) {
    const r = await this.call('fp_mark_chores_paid', {
      p_member_id: memberId,
      p_expected_cents: expectedCents,
      p_note: note,
      p_by_id: byId,
    });
    return r.amountCents ?? 0;
  }

  private async call(fn: string, args: Record<string, unknown>, ping = true): Promise<Result> {
    const { data, error } = await this.base.rpcWithAuth(fn, args);
    if (error) {
      // PostgREST: function not in the schema cache, i.e. 0003 hasn't been run.
      if (error.code === 'PGRST202') throw new ChoresUnavailableError();
      if (error.code?.startsWith('22')) throw new RepoError('invalid', 'That change was not accepted (bad input).');
      throw new RepoError('network', error.message);
    }
    const r = data as Result;
    if (!r?.ok) {
      const code = r?.error ?? 'invalid';
      const msg =
        code === 'unauthorized'
          ? 'You were signed out. Please sign in again.'
          : code === 'locked'
            ? 'Too many tries. Wait 15 minutes and try again.'
            : (r?.message ?? 'That change was not accepted.');
      throw new RepoError(code, msg);
    }
    if (ping) this.base.pingChanged();
    return r;
  }
}
