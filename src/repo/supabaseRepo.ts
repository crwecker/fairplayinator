// Production Repo: every read and write is an RPC to a SECURITY DEFINER function. With
// migration 0004 (multi-family) calls carry a session token from fp_family_login and
// the server scopes everything to that family; before 0004 they carry the old family
// passcode. Tables are not reachable with the anon key. After each mutation we
// broadcast a data-free "changed" ping on the family's Realtime channel so other open
// tabs refetch.

import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AppState,
  AuthMode,
  CardDetails,
  CardPrefKind,
  CheckInInput,
  CpePart,
  CreateFamilyResult,
  Credential,
  FamilySession,
  LoginResult,
  MemberInput,
  NewFamilyInput,
  Repo,
  VerifyResult,
} from './types';
import { RepoError } from './types';

/** Realtime channel before 0004 (one family per database). */
const LEGACY_CHANNEL = 'fairplayinator-changes';

/** The migration that adds each newer RPC, for a useful message when it hasn't been run. */
const NEEDS_MIGRATION: Record<string, string> = {
  fp_set_card_pay: '0002_card_pay.sql to enable editing pay',
  fp_update_cpe: '0005_card_cpe.sql to enable editing CPE',
  fp_add_card: '0006_custom_cards.sql to enable adding cards',
  fp_set_card_details: '0006_custom_cards.sql to enable editing card details',
};

interface RpcResult {
  ok: boolean;
  error?: 'unauthorized' | 'locked' | 'invalid';
  message?: string;
  state?: AppState;
  inserted?: number;
  id?: string;
}

type SessionPayload = { ok: true } & FamilySession;

export class SupabaseRepo implements Repo {
  readonly mode = 'supabase' as const;
  private client: SupabaseClient;
  private credential: Credential | null = null;
  private channel: RealtimeChannel | null = null;
  private channelName: string | null = null;
  private listeners = new Set<() => void>();
  private probedMode: Promise<AuthMode> | null = null;

  constructor(url: string, anonKey: string) {
    this.client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  /** 0004 adds fp_api_version; PGRST202 (function missing) means the passcode era. */
  authMode(): Promise<AuthMode> {
    this.probedMode ??= (async () => {
      const { data, error } = await this.client.rpc('fp_api_version');
      if (error) {
        if (error.code === 'PGRST202') return 'passcode';
        this.probedMode = null; // network trouble: probe again next time
        throw new RepoError('network', error.message);
      }
      return (data as number) >= 4 ? 'family' : 'passcode';
    })();
    return this.probedMode;
  }

  setCredential(credential: Credential | null): void {
    this.credential = credential;
    const name = !credential ? null : credential.kind === 'passcode' ? LEGACY_CHANNEL : credential.channel;
    if (name === this.channelName) return;
    if (this.channel) void this.client.removeChannel(this.channel);
    this.channel = null;
    this.channelName = name;
    if (!name) return;
    const ch = this.client.channel(name, { config: { broadcast: { self: false } } });
    ch.on('broadcast', { event: 'changed' }, () => {
      for (const l of this.listeners) l();
    });
    ch.subscribe();
    this.channel = ch;
  }

  async familyLogin(familyName: string, passphrase: string): Promise<LoginResult> {
    const { data, error } = await this.client.rpc('fp_family_login', { p_family: familyName, p_passphrase: passphrase });
    if (error) throw new RepoError('network', error.message);
    const r = data as SessionPayload | { ok: false; error?: string };
    if (r?.ok) return r;
    return { ok: false, error: r?.error === 'locked' ? 'locked' : 'unauthorized' };
  }

  async createFamily(input: NewFamilyInput): Promise<CreateFamilyResult> {
    const { data, error } = await this.client.rpc('fp_create_family', {
      p_name: input.name,
      p_passphrase: input.passphrase,
      p_members: input.members,
    });
    if (error) throw new RepoError('network', error.message);
    const r = data as SessionPayload | { ok: false; error?: string; message?: string };
    if (r?.ok) return r;
    return {
      ok: false,
      error: r?.error === 'locked' ? 'locked' : 'invalid',
      message: r?.message ?? 'That family could not be created.',
    };
  }

  async logout(): Promise<void> {
    if (this.credential?.kind !== 'session') return;
    await this.client.rpc('fp_logout', { p_session: this.credential.token });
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

  async addCard(details: Required<CardDetails>, byId: string) {
    const r = await this.call('fp_add_card', { p_details: details, p_by_id: byId });
    return r.id as string;
  }

  async setCardDetails(cardId: string, details: CardDetails, expected: boolean, byId: string) {
    await this.call('fp_set_card_details', { p_card_id: cardId, p_details: details, p_expected: expected, p_by_id: byId });
  }

  async updateCpe(cardId: string, part: CpePart, text: string, byId: string) {
    await this.call('fp_update_cpe', { p_card_id: cardId, p_part: part, p_text: text, p_by_id: byId });
  }

  async updateMsc(cardId: string, text: string, byId: string) {
    await this.call('fp_update_msc', { p_card_id: cardId, p_text: text, p_by_id: byId });
  }

  async updateNotes(cardId: string, text: string, byId: string) {
    await this.call('fp_update_notes', { p_card_id: cardId, p_text: text, p_by_id: byId });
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

  async setCardPref(memberId: string, cardId: string, kind: CardPrefKind | null) {
    await this.call('fp_set_card_pref', { p_member_id: memberId, p_card_id: cardId, p_kind: kind });
  }

  async deleteCard(cardId: string, byId: string) {
    await this.call('fp_delete_card', { p_card_id: cardId, p_by_id: byId });
  }

  async restoreCard(cardId: string, byId: string) {
    await this.call('fp_restore_card', { p_card_id: cardId, p_by_id: byId });
  }

  onRemoteChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** For feature modules with their own RPCs (chores): adds the credential, returns the raw result. */
  async rpcWithAuth(fn: string, args: Record<string, unknown>) {
    return this.client.rpc(fn, { ...this.authArgs(), ...args });
  }

  /** Tell other open clients something changed (data-free broadcast). */
  pingChanged(): void {
    if (this.channel) void this.channel.send({ type: 'broadcast', event: 'changed', payload: {} });
  }

  private authArgs(): Record<string, string> {
    if (!this.credential) throw new RepoError('unauthorized', 'Not signed in.');
    return this.credential.kind === 'session' ? { p_session: this.credential.token } : { p_passcode: this.credential.passcode };
  }

  private async call(fn: string, args: Record<string, unknown>, ping = true): Promise<RpcResult> {
    const { data, error } = await this.client.rpc(fn, { ...this.authArgs(), ...args });
    if (error) {
      // PostgREST: function not found in the schema cache (migration not run yet).
      if (error.code === 'PGRST202' && NEEDS_MIGRATION[fn]) {
        throw new RepoError('invalid', `Run supabase/migrations/${NEEDS_MIGRATION[fn]}.`);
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
          ? this.credential?.kind === 'session'
            ? 'You were signed out. Please sign in again.'
            : 'The family passcode was rejected.'
          : code === 'locked'
            ? 'Too many tries. Wait 15 minutes and try again.'
            : (r?.message ?? 'That change was not accepted.');
      throw new RepoError(code, msg);
    }
    if (ping) this.pingChanged();
    return r;
  }
}
