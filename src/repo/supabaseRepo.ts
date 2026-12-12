// Production Repo: every read and write is an RPC to a SECURITY DEFINER function that
// checks the family passcode (see supabase/migrations/0001_init.sql). Tables are not
// reachable with the anon key. After each mutation we broadcast a data-free "changed"
// ping on a Realtime channel so other open tabs refetch.

import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { AppState, BaselineShare, CheckInInput, MemberInput, Repo, VerifyResult } from './types';
import { RepoError } from './types';

const CHANNEL = 'fairplayinator-changes';

interface RpcResult {
  ok: boolean;
  error?: 'unauthorized' | 'locked' | 'invalid';
  message?: string;
  state?: AppState;
  inserted?: number;
  id?: string;
}

export class SupabaseRepo implements Repo {
  readonly mode = 'supabase' as const;
  private client: SupabaseClient;
  private passcode: string | null = null;
  private channel: RealtimeChannel;
  private listeners = new Set<() => void>();

  constructor(url: string, anonKey: string) {
    this.client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    this.channel = this.client.channel(CHANNEL, { config: { broadcast: { self: false } } });
    this.channel.on('broadcast', { event: 'changed' }, () => {
      for (const l of this.listeners) l();
    });
    this.channel.subscribe();
  }

  setPasscode(passcode: string | null): void {
    this.passcode = passcode;
  }

  async verifyPasscode(passcode: string): Promise<VerifyResult> {
    const { data, error } = await this.client.rpc('fp_verify_passcode', { p_passcode: passcode });
    if (error) throw new RepoError('network', error.message);
    const r = data as RpcResult;
    if (r?.ok) return 'ok';
    return r?.error === 'locked' ? 'locked' : 'unauthorized';
  }

  async getState(): Promise<AppState> {
    const r = await this.call('fp_get_state', {}, false);
    const state = r.state as AppState;
    // Before migration 0002 the server doesn't send payCents: treat as "use the default".
    for (const cs of Object.values(state.cardStates)) cs.payCents ??= null;
    return state;
  }

  async setCardPay(cardId: string, cents: number | null, byId: string) {
    await this.call('fp_set_card_pay', { p_card_id: cardId, p_cents: cents, p_by_id: byId });
  }

  async dealCard(cardId: string, toId: string, byId: string) {
    await this.call('fp_deal_card', { p_card_id: cardId, p_to_id: toId, p_by_id: byId });
  }

  async releaseCard(cardId: string, byId: string) {
    await this.call('fp_release_card', { p_card_id: cardId, p_by_id: byId });
  }

  async setInPlay(cardId: string, inPlay: boolean, byId: string) {
    await this.call('fp_set_in_play', { p_card_id: cardId, p_in_play: inPlay, p_by_id: byId });
  }

  async updateMsc(cardId: string, text: string, byId: string) {
    await this.call('fp_update_msc', { p_card_id: cardId, p_text: text, p_by_id: byId });
  }

  async updateNotes(cardId: string, text: string, byId: string) {
    await this.call('fp_update_notes', { p_card_id: cardId, p_text: text, p_by_id: byId });
  }

  async saveBaseline(cardId: string, shares: BaselineShare[], isPlaceholder: boolean, byId: string) {
    await this.call('fp_save_baseline', {
      p_card_id: cardId,
      p_shares: shares,
      p_is_placeholder: isPlaceholder,
      p_by_id: byId,
    });
  }

  async seedBaselines(mapping: Record<string, BaselineShare[]>, byId: string | null) {
    const r = await this.call('fp_seed_baselines', { p_mapping: mapping, p_by_id: byId });
    return r.inserted ?? 0;
  }

  async addCheckIn(input: CheckInInput, byId: string) {
    await this.call('fp_add_check_in', {
      p_held_on: input.heldOn,
      p_attendees: input.attendees,
      p_wins: input.wins,
      p_struggles: input.struggles,
      p_redeals: input.redeals,
      p_notes: input.notes,
      p_by_id: byId,
    });
  }

  async upsertMember(input: MemberInput, byId: string | null) {
    const r = await this.call('fp_upsert_member', {
      p_id: input.id ?? null,
      p_name: input.name,
      p_role: input.role,
      p_birth_year: input.birthYear,
      p_slot: input.slot,
      p_color: input.color,
      p_by_id: byId,
    });
    return r.id as string;
  }

  async deleteMember(memberId: string, byId: string | null) {
    await this.call('fp_delete_member', { p_member_id: memberId, p_by_id: byId });
  }

  onRemoteChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** For feature modules with their own RPCs (chores): passes the passcode, returns the raw result. */
  async rpcWithPasscode(fn: string, args: Record<string, unknown>) {
    if (!this.passcode) throw new RepoError('unauthorized', 'Not signed in.');
    return this.client.rpc(fn, { p_passcode: this.passcode, ...args });
  }

  /** Tell other open clients something changed (data-free broadcast). */
  pingChanged(): void {
    void this.channel.send({ type: 'broadcast', event: 'changed', payload: {} });
  }

  private async call(fn: string, args: Record<string, unknown>, ping = true): Promise<RpcResult> {
    if (!this.passcode) throw new RepoError('unauthorized', 'Not signed in.');
    const { data, error } = await this.client.rpc(fn, { p_passcode: this.passcode, ...args });
    if (error) {
      // PostgREST: function not found in the schema cache (migration not run yet).
      if (error.code === 'PGRST202' && fn === 'fp_set_card_pay') {
        throw new RepoError('invalid', 'Run supabase/migrations/0002_card_pay.sql to enable editing pay.');
      }
      // Malformed uuid/date arguments fail in Postgres before the function body runs (class 22).
      if (error.code?.startsWith('22')) throw new RepoError('invalid', 'That change was not accepted (bad input).');
      throw new RepoError('network', error.message);
    }
    const r = data as RpcResult;
    if (!r?.ok) {
      const code = r?.error ?? 'invalid';
      const msg =
        code === 'unauthorized'
          ? 'The family passcode was rejected.'
          : code === 'locked'
            ? 'Too many tries. Wait 15 minutes and try again.'
            : (r?.message ?? 'That change was not accepted.');
      throw new RepoError(code, msg);
    }
    if (ping) void this.channel.send({ type: 'broadcast', event: 'changed', payload: {} });
    return r;
  }
}
