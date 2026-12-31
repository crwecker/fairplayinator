// The data contract shared by the UI, the mock (localStorage) repo, the Supabase repo,
// and the SQL in supabase/migrations/0001_init.sql. fp_get_state returns AppState as
// jsonb with exactly these camelCase keys; each Repo method maps to one fp_* RPC.

import type { Frequency, SlotId, SuitId } from '../data/types';

export type Role = 'parent' | 'adult' | 'teen' | 'child';
export const ROLES: Role[] = ['parent', 'adult', 'teen', 'child'];

export interface Member {
  id: string;
  name: string;
  role: Role;
  /** Kids only; adults leave it null. Age = current year - birthYear. */
  birthYear: number | null;
  /** Optional household slot (legacy; unused by the app). At most one member per slot. */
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
  /** The family's own minimum standard, one point per line. '' = show the deck's examples. */
  agreedMsc: string;
  notes: string;
  /** The family's own CPE wording (0005). null or absent = use the deck's text. */
  conception?: string | null;
  planning?: string | null;
  execution?: string | null;
  /**
   * Parent override of the card's allowance, in weekly cents. null = use the deck default,
   * 0 = unpaid. Older databases (before 0002_card_pay.sql) don't send it; treat as null.
   */
  payCents: number | null;
  /** What this family changed on the card (0006). null or absent = nothing; see domain/familyDeck. */
  details?: CardDetails | null;
  /** True for a card this family added (0006); then `details` has every field. */
  custom?: boolean;
  /** Soft delete (0004). Deleted cards are hidden; restoring brings the owner back too. */
  deletedAt?: string | null;
  deletedBy?: string | null;
  updatedAt: string;
  updatedBy: string | null;
}

/** The card fields a family can edit (0006). For a deck card, only the ones that differ from it. */
export interface CardDetails {
  name?: string;
  summary?: string;
  suit?: SuitId;
  hoursPerWeek?: number;
  frequency?: Frequency;
  dailyGrind?: boolean;
  happyHand?: boolean;
  expected?: boolean;
  minOwnerAge?: number;
  /** null = nobody younger than minOwnerAge helps. */
  minHelperAge?: number | null;
}

/** The three parts of owning a card; also the CardState / Card field names. */
export type CpePart = 'conception' | 'planning' | 'execution';
export const CPE_PARTS: CpePart[] = ['conception', 'planning', 'execution'];

export type CardPrefKind = 'favorite' | 'hidden';

/** Per-person card preference (0004). One per card per person. */
export interface CardPref {
  memberId: string;
  cardId: string;
  kind: CardPrefKind;
}

export type CardEventKind =
  | 'taken'
  | 'released'
  | 'dealt'
  | 'in-play'
  | 'out-of-play'
  | 'msc-updated'
  | 'notes-updated'
  | 'cpe-updated'
  /** Legacy event kind from the removed Baseline page; old history may contain it. */
  | 'baseline-updated'
  | 'pay-updated'
  | 'card-added'
  | 'details-updated'
  | 'deleted'
  | 'restored';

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
  /**
   * Legacy: the database still returns baseline data, but the app no longer uses it.
   * Typed loosely so old and new servers both fit.
   */
  baselines?: unknown;
  /** Most recent first (server caps at 500). */
  events: CardEvent[];
  /** Most recent first. */
  checkIns: CheckIn[];
  /** Per-person favorites/hidden (0004; absent on older servers). */
  prefs?: CardPref[];
  /** The signed-in family (0004; absent on older servers). */
  family?: { id: string; name: string; channel: string };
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

/**
 * How the app signs in. 'family' (0004+): family name + passphrase, then a session
 * token. 'passcode': the older single-family passcode (before 0004 was run).
 */
export type AuthMode = 'family' | 'passcode';

export type Credential =
  | { kind: 'session'; token: string; channel: string | null }
  | { kind: 'passcode'; passcode: string };

export interface FamilySession {
  session: string;
  familyId: string;
  familyName: string;
  channel: string;
}

export type LoginResult = ({ ok: true } & FamilySession) | { ok: false; error: 'unauthorized' | 'locked' };

export interface NewFamilyMember {
  name: string;
  role: Role;
  birthYear: number | null;
  color: string;
}

export interface NewFamilyInput {
  name: string;
  passphrase: string;
  members: NewFamilyMember[];
}

export type CreateFamilyResult = ({ ok: true } & FamilySession) | { ok: false; error: 'invalid' | 'locked'; message: string };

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
 * One implementation per backend. The credential (session token, or the legacy passcode)
 * is set after sign-in (setCredential) and sent with every call; `byId` is the acting
 * member for card_event.by_id / updated_by. Mutations reject with RepoError on a bad
 * credential or failed validation.
 */
export interface Repo {
  readonly mode: 'mock' | 'supabase';
  /** Which sign-in the backend supports (probes fp_api_version). */
  authMode(): Promise<AuthMode>;
  setCredential(credential: Credential | null): void;
  /** fp_family_login: generic 'unauthorized' for unknown name or wrong passphrase. */
  familyLogin(familyName: string, passphrase: string): Promise<LoginResult>;
  /** fp_create_family: start a new family (rate limited) and sign in to it. */
  createFamily(input: NewFamilyInput): Promise<CreateFamilyResult>;
  /** fp_logout: forget the current session on the server. */
  logout(): Promise<void>;
  /** Legacy (before 0004): fp_verify_passcode. 'locked' after too many wrong tries. */
  verifyPasscode(passcode: string): Promise<VerifyResult>;
  /** fp_get_state */
  getState(): Promise<AppState>;
  /** fp_deal_card: whole CPE to `toId`. Logs 'taken' when toId === byId, else 'dealt'. */
  dealCard(cardId: string, toId: string, byId: string): Promise<void>;
  /** fp_release_card */
  releaseCard(cardId: string, byId: string): Promise<void>;
  /** fp_set_in_play: explicit in/out of play (overrides the suit default). */
  setInPlay(cardId: string, inPlay: boolean, byId: string): Promise<void>;
  /** fp_add_card (0006): a card of the family's own. Returns its new id. */
  addCard(details: Required<CardDetails>, byId: string): Promise<string>;
  /**
   * fp_set_card_details (0006): replaces what the family changed on a card ({} = back to the
   * deck; not allowed for added cards). `expected` is the resulting value, since the server
   * doesn't know the deck: an expected card can't have an owner, so it is released.
   */
  setCardDetails(cardId: string, details: CardDetails, expected: boolean, byId: string): Promise<void>;
  /** fp_update_cpe (0005): replaces one part of the card's CPE; blank = back to the deck's text. */
  updateCpe(cardId: string, part: CpePart, text: string, byId: string): Promise<void>;
  /** fp_update_msc: replaces the card's standard; '' = back to the deck's examples. */
  updateMsc(cardId: string, text: string, byId: string): Promise<void>;
  /** fp_update_notes */
  updateNotes(cardId: string, text: string, byId: string): Promise<void>;
  /**
   * fp_set_card_pay (migration 0002): parents only. cents null = back to the deck default,
   * 0 = unpaid, otherwise weekly cents (max 100000). The UI hides it for expected cards
   * (the server doesn't know the deck).
   */
  setCardPay(cardId: string, cents: number | null, byId: string): Promise<void>;
  /** fp_add_check_in */
  addCheckIn(input: CheckInInput, byId: string): Promise<void>;
  /** fp_upsert_member: returns the member id. */
  upsertMember(input: MemberInput, byId: string | null): Promise<string>;
  /** fp_delete_member: releases their cards (the server also clears legacy baseline shares). */
  deleteMember(memberId: string, byId: string | null): Promise<void>;
  /** fp_set_card_pref (0004): favorite / hidden for one person; null clears it. */
  setCardPref(memberId: string, cardId: string, kind: CardPrefKind | null): Promise<void>;
  /** fp_delete_card (0004): soft delete for the family. */
  deleteCard(cardId: string, byId: string): Promise<void>;
  /** fp_restore_card (0004) */
  restoreCard(cardId: string, byId: string): Promise<void>;
  /** Subscribe to "something changed" pings from other clients. Returns unsubscribe. */
  onRemoteChange(cb: () => void): () => void;
}
