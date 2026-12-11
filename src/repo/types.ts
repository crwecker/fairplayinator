// The data contract shared by the UI, the mock (localStorage) repo, the Supabase repo,
// and the SQL in supabase/migrations/0001_init.sql. fp_get_state returns AppState as
// jsonb with exactly these camelCase keys; each Repo method maps to one fp_* RPC.

import type { SlotId } from '../data/types';

export type Role = 'parent' | 'adult' | 'teen' | 'child';
export const ROLES: Role[] = ['parent', 'adult', 'teen', 'child'];

export interface Member {
  id: string;
  name: string;
  role: Role;
  /** Kids only; adults leave it null. Age = current year - birthYear. */
  birthYear: number | null;
  /** Household slot used to map placeholder baselines; at most one member per slot. */
  slot: SlotId | null;
  /** CSS hex color, e.g. "#2563eb". */
  color: string;
  createdAt: string;
}

export interface CardState {
  cardId: string;
  ownerId: string | null;
  ownedSince: string | null;
  /** null = suit default (wild cards out of play, everything else in play). */
  inPlay: boolean | null;
  agreedMsc: string;
  notes: string;
  /**
   * Parent override of the card's allowance, in weekly cents. null = use the deck default,
   * 0 = unpaid. Older databases (before 0002_card_pay.sql) don't send it; treat as null.
   */
  payCents: number | null;
  updatedAt: string;
  updatedBy: string | null;
}

export interface BaselineShare {
  memberId: string;
  percent: number;
}

export interface BaselineCard {
  cardId: string;
  isPlaceholder: boolean;
  /** Empty = nobody does this today. Otherwise integer percents summing to 100. */
  shares: BaselineShare[];
  updatedAt: string;
}

export type CardEventKind =
  | 'taken'
  | 'released'
  | 'dealt'
  | 'in-play'
  | 'out-of-play'
  | 'msc-updated'
  | 'notes-updated'
  | 'baseline-updated'
  | 'pay-updated';

export interface CardEvent {
  id: string;
  cardId: string;
  kind: CardEventKind;
  fromId: string | null;
  toId: string | null;
  byId: string | null;
  at: string;
}

export interface CheckIn {
  id: string;
  /** ISO date, YYYY-MM-DD. */
  heldOn: string;
  /** Member ids. */
  attendees: string[];
  wins: string;
  struggles: string;
  redeals: string;
  notes: string;
  createdBy: string | null;
  createdAt: string;
}

export interface AppState {
  members: Member[];
  /** Keyed by card id; cards with no row have default state. */
  cardStates: Record<string, CardState>;
  /** Keyed by card id; cards with no row have no recorded baseline. */
  baselines: Record<string, BaselineCard>;
  /** Most recent first (server caps at 500). */
  events: CardEvent[];
  /** Most recent first. */
  checkIns: CheckIn[];
}

export interface MemberInput {
  /** Omit to create. */
  id?: string;
  name: string;
  role: Role;
  birthYear: number | null;
  slot: SlotId | null;
  color: string;
}

export interface CheckInInput {
  heldOn: string;
  attendees: string[];
  wins: string;
  struggles: string;
  redeals: string;
  notes: string;
}

export type VerifyResult = 'ok' | 'unauthorized' | 'locked';

/** Errors with a stable code so the UI can react (e.g. bounce to login on 'unauthorized'). */
export type RepoErrorCode = 'unauthorized' | 'locked' | 'invalid' | 'network';

export class RepoError extends Error {
  readonly code: RepoErrorCode;
  constructor(code: RepoErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = 'RepoError';
  }
}

/**
 * One implementation per backend. The passcode is set once after login (setPasscode) and
 * sent with every call; `byId` is the acting member for card_event.by_id / updated_by.
 * Mutations reject with RepoError on bad passcode or failed validation.
 */
export interface Repo {
  readonly mode: 'mock' | 'supabase';
  setPasscode(passcode: string | null): void;
  /** fp_verify_passcode: 'locked' after too many wrong tries (15-minute window). */
  verifyPasscode(passcode: string): Promise<VerifyResult>;
  /** fp_get_state */
  getState(): Promise<AppState>;
  /** fp_deal_card: whole CPE to `toId`. Logs 'taken' when toId === byId, else 'dealt'. */
  dealCard(cardId: string, toId: string, byId: string): Promise<void>;
  /** fp_release_card */
  releaseCard(cardId: string, byId: string): Promise<void>;
  /** fp_set_in_play: explicit in/out of play (overrides the suit default). */
  setInPlay(cardId: string, inPlay: boolean, byId: string): Promise<void>;
  /** fp_update_msc */
  updateMsc(cardId: string, text: string, byId: string): Promise<void>;
  /** fp_update_notes */
  updateNotes(cardId: string, text: string, byId: string): Promise<void>;
  /**
   * fp_set_card_pay (migration 0002): parents only. cents null = back to the deck default,
   * 0 = unpaid, otherwise weekly cents (max 100000). The UI hides it for expected cards
   * (the server doesn't know the deck).
   */
  setCardPay(cardId: string, cents: number | null, byId: string): Promise<void>;
  /** fp_save_baseline: shares must sum to 100, or be empty (nobody). */
  saveBaseline(cardId: string, shares: BaselineShare[], isPlaceholder: boolean, byId: string): Promise<void>;
  /** fp_seed_baselines: inserts placeholders only for cards with no baseline yet. Returns count inserted. */
  seedBaselines(mapping: Record<string, BaselineShare[]>, byId: string | null): Promise<number>;
  /** fp_add_check_in */
  addCheckIn(input: CheckInInput, byId: string): Promise<void>;
  /** fp_upsert_member: returns the member id. */
  upsertMember(input: MemberInput, byId: string | null): Promise<string>;
  /** fp_delete_member: releases their cards and removes their baseline shares. */
  deleteMember(memberId: string, byId: string | null): Promise<void>;
  /** Subscribe to "something changed" pings from other clients. Returns unsubscribe. */
  onRemoteChange(cb: () => void): () => void;
}
