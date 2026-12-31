// MOCK MODE: a localStorage-backed Repo used when VITE_SUPABASE_URL is unset (local dev,
// tests, screenshots). Mirrors the SQL functions' rules so behaviour matches production.

import type {
  AppState,
  AuthMode,
  CardDetails,
  CardEvent,
  CardEventKind,
  CardPrefKind,
  CardState,
  CheckInInput,
  CpePart,
  CreateFamilyResult,
  Credential,
  FamilySession,
  LoginResult,
  Member,
  MemberInput,
  NewFamilyInput,
  Repo,
  VerifyResult,
} from './types';
import { RepoError } from './types';
import { familyCard } from '../domain/familyDeck';
import {
  MAX_CUSTOM_CARDS,
  familyKey,
  validateNewFamily,
  validateCardDetails,
  validateCardId,
  validateCardPay,
  validateCheckIn,
  validateCpe,
  validateMember,
  validateText,
} from '../domain/validation';

/** The demo family every browser starts with in mock mode. */
export const DEMO_FAMILY = 'Demo';
export const DEMO_PASSPHRASE = 'demo passphrase';
/** Families, sessions and rate-limit logs for mock mode. */
export const MOCK_REGISTRY_KEY = 'fairplayinator.mock.families.v1';
const STATE_KEY_PREFIX = 'fairplayinator.mock.v1.';
/** Each family's app state lives under its own key. */
export function mockStateKey(familyId: string): string {
  return `${STATE_KEY_PREFIX}${familyId}`;
}
const LOCK_AFTER = 10;
const LOCK_WINDOW_MS = 15 * 60 * 1000;
const CREATE_LIMIT = 5;
const CREATE_WINDOW_MS = 60 * 60 * 1000;

interface MockFamily {
  id: string;
  name: string;
  passphrase: string;
  channel: string;
  createdAt: string;
}

interface Registry {
  families: MockFamily[];
  /** token -> family id */
  sessions: Record<string, string>;
  /** familyKey -> failure timestamps */
  failures: Record<string, number[]>;
  creations: number[];
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface MockRepoOptions {
  storage: KeyValueStore;
  /** Builds the demo family's initial state. */
  seed: () => AppState;
  now?: () => Date;
  newId?: () => string;
}

export function emptyState(): AppState {
  return { members: [], cardStates: {}, events: [], checkIns: [], prefs: [] };
}

export class MockRepo implements Repo {
  readonly mode = 'mock' as const;
  private credential: Credential | null = null;
  private readonly opts: Required<MockRepoOptions>;
  private listeners = new Set<() => void>();

  constructor(opts: MockRepoOptions) {
    this.opts = {
      now: () => new Date(),
      newId: () => crypto.randomUUID(),
      ...opts,
    };
  }

  async authMode(): Promise<AuthMode> {
    return 'family';
  }

  setCredential(credential: Credential | null): void {
    this.credential = credential;
  }

  /** Same shape as fp_family_login: generic 'unauthorized', 10 failures per name lock it. */
  async familyLogin(familyName: string, passphrase: string): Promise<LoginResult> {
    const reg = this.registry();
    const key = familyKey(familyName);
    const now = this.opts.now().getTime();
    const fails = (reg.failures[key] ?? []).filter((t) => now - t < LOCK_WINDOW_MS);
    if (fails.length >= LOCK_AFTER) return { ok: false, error: 'locked' };
    const fam = reg.families.find((f) => familyKey(f.name) === key);
    if (fam && fam.passphrase === passphrase) return { ok: true, ...this.issue(reg, fam) };
    reg.failures[key] = [...fails, now];
    this.saveRegistry(reg);
    return { ok: false, error: 'unauthorized' };
  }

  async createFamily(input: NewFamilyInput): Promise<CreateFamilyResult> {
    const reg = this.registry();
    const now = this.opts.now().getTime();
    reg.creations = reg.creations.filter((t) => now - t < CREATE_WINDOW_MS);
    if (reg.creations.length >= CREATE_LIMIT) {
      return { ok: false, error: 'locked', message: 'Too many new families right now. Try again in an hour.' };
    }
    reg.creations.push(now);
    this.saveRegistry(reg);
    const err = validateNewFamily(input, new Set(reg.families.map((f) => familyKey(f.name))), this.opts.now().getFullYear());
    if (err) return { ok: false, error: 'invalid', message: err };
    const at = this.opts.now().toISOString();
    const fam: MockFamily = { id: this.opts.newId(), name: input.name.trim(), passphrase: input.passphrase, channel: `mock-${this.opts.newId()}`, createdAt: at };
    reg.families.push(fam);
    const members: Member[] = input.members.map((m, i) => ({
      id: this.opts.newId(),
      name: m.name.trim(),
      role: m.role,
      birthYear: m.birthYear,
      slot: null,
      color: m.color,
      createdAt: new Date(this.opts.now().getTime() + i).toISOString(),
    }));
    this.opts.storage.setItem(mockStateKey(fam.id), JSON.stringify({ ...emptyState(), members }));
    return { ok: true, ...this.issue(reg, fam) };
  }

  async logout(): Promise<void> {
    if (this.credential?.kind !== 'session') return;
    const reg = this.registry();
    delete reg.sessions[this.credential.token];
    this.saveRegistry(reg);
  }

  /** Mock mode has no legacy passcode. */
  async verifyPasscode(): Promise<VerifyResult> {
    return 'unauthorized';
  }

  /** The signed-in family's id (used to scope mock chores), or null. */
  familyId(): string | null {
    if (this.credential?.kind !== 'session') return null;
    return this.registry().sessions[this.credential.token] ?? null;
  }

  async getState(): Promise<AppState> {
    const familyId = this.auth();
    const fam = this.registry().families.find((f) => f.id === familyId)!;
    return { ...structuredClone(this.load()), family: { id: fam.id, name: fam.name, channel: fam.channel } };
  }

  async setCardPref(memberId: string, cardId: string, kind: CardPrefKind | null): Promise<void> {
    this.mutate(null, (s) => {
      check(validateCardId(cardId));
      if (!s.members.some((m) => m.id === memberId)) throw invalid('Unknown member.');
      const prefs = (s.prefs ?? []).filter((p) => !(p.memberId === memberId && p.cardId === cardId));
      if (kind) prefs.push({ memberId, cardId, kind });
      s.prefs = prefs;
    });
  }

  async deleteCard(cardId: string, byId: string): Promise<void> {
    this.mutate(byId, (s, at) => {
      check(validateCardId(cardId));
      const cs = cardState(s, cardId, at);
      cs.deletedAt = at;
      cs.deletedBy = byId;
      touch(cs, at, byId);
      this.event(s, cardId, 'deleted', null, null, byId, at);
    });
  }

  async restoreCard(cardId: string, byId: string): Promise<void> {
    this.mutate(byId, (s, at) => {
      check(validateCardId(cardId));
      const cs = s.cardStates[cardId];
      if (!cs?.deletedAt) return false;
      cs.deletedAt = null;
      cs.deletedBy = null;
      touch(cs, at, byId);
      this.event(s, cardId, 'restored', null, null, byId, at);
    });
  }

  async dealCard(cardId: string, toId: string, byId: string): Promise<void> {
    this.mutate(byId, (s, at) => {
      check(validateCardId(cardId));
      if (familyCard(cardId, s.cardStates[cardId])?.expected) throw invalid('Expected cards belong to everyone and are not dealt.');
      if (!s.members.some((m) => m.id === toId)) throw invalid('Unknown member.');
      const cs = cardState(s, cardId, at);
      if (cs.ownerId === toId) return false;
      const from = cs.ownerId;
      cs.ownerId = toId;
      cs.ownedSince = at;
      touch(cs, at, byId);
      this.event(s, cardId, toId === byId ? 'taken' : 'dealt', from, toId, byId, at);
    });
  }

  async releaseCard(cardId: string, byId: string): Promise<void> {
    this.mutate(byId, (s, at) => {
      check(validateCardId(cardId));
      const cs = s.cardStates[cardId];
      if (!cs?.ownerId) return false;
      const from = cs.ownerId;
      cs.ownerId = null;
      cs.ownedSince = null;
      touch(cs, at, byId);
      this.event(s, cardId, 'released', from, null, byId, at);
    });
  }

  async setInPlay(cardId: string, inPlay: boolean, byId: string): Promise<void> {
    this.mutate(byId, (s, at) => {
      check(validateCardId(cardId));
      const cs = cardState(s, cardId, at);
      cs.inPlay = inPlay;
      touch(cs, at, byId);
      this.event(s, cardId, inPlay ? 'in-play' : 'out-of-play', null, null, byId, at);
    });
  }

  async addCard(details: Required<CardDetails>, byId: string): Promise<string> {
    const cardId = `custom-${this.opts.newId()}`;
    this.mutate(byId, (s, at) => {
      check(validateCardDetails(details, true));
      if (Object.values(s.cardStates).filter((c) => c.custom).length >= MAX_CUSTOM_CARDS) {
        throw invalid(`A family can add up to ${MAX_CUSTOM_CARDS} cards.`);
      }
      const cs = cardState(s, cardId, at);
      cs.custom = true;
      cs.details = { ...details };
      touch(cs, at, byId);
      this.event(s, cardId, 'card-added', null, null, byId, at);
    });
    return cardId;
  }

  async setCardDetails(cardId: string, details: CardDetails, expected: boolean, byId: string): Promise<void> {
    this.mutate(byId, (s, at) => {
      check(validateCardId(cardId) ?? validateCardDetails(details, !!s.cardStates[cardId]?.custom));
      const cs = cardState(s, cardId, at);
      cs.details = Object.keys(details).length > 0 ? { ...details } : null;
      this.event(s, cardId, 'details-updated', null, null, byId, at);
      if (expected && cs.ownerId) {
        this.event(s, cardId, 'released', cs.ownerId, null, byId, at);
        cs.ownerId = null;
        cs.ownedSince = null;
      }
      touch(cs, at, byId);
    });
  }

  async updateCpe(cardId: string, part: CpePart, text: string, byId: string): Promise<void> {
    this.mutate(byId, (s, at) => {
      check(validateCardId(cardId) ?? validateCpe(part, text));
      const cs = cardState(s, cardId, at);
      cs[part] = text.trim() || null;
      touch(cs, at, byId);
      this.event(s, cardId, 'cpe-updated', null, null, byId, at);
    });
  }

  async updateMsc(cardId: string, text: string, byId: string): Promise<void> {
    this.mutate(byId, (s, at) => {
      check(validateCardId(cardId) ?? validateText(text));
      const cs = cardState(s, cardId, at);
      cs.agreedMsc = text;
      touch(cs, at, byId);
      this.event(s, cardId, 'msc-updated', null, null, byId, at);
    });
  }

  async updateNotes(cardId: string, text: string, byId: string): Promise<void> {
    this.mutate(byId, (s, at) => {
      check(validateCardId(cardId) ?? validateText(text));
      const cs = cardState(s, cardId, at);
      cs.notes = text;
      touch(cs, at, byId);
      this.event(s, cardId, 'notes-updated', null, null, byId, at);
    });
  }

  async setCardPay(cardId: string, cents: number | null, byId: string): Promise<void> {
    this.mutate(byId, (s, at) => {
      check(validateCardId(cardId) ?? validateCardPay(cents));
      if (s.members.find((m) => m.id === byId)?.role !== 'parent') throw invalid('Only a parent can change allowances.');
      const cs = cardState(s, cardId, at);
      cs.payCents = cents;
      touch(cs, at, byId);
      this.event(s, cardId, 'pay-updated', null, null, byId, at);
    });
  }

  async addCheckIn(input: CheckInInput, byId: string): Promise<void> {
    this.mutate(byId, (s, at) => {
      check(validateCheckIn(input, memberIds(s)));
      s.checkIns.unshift({ id: this.opts.newId(), ...input, attendees: [...input.attendees], createdBy: byId, createdAt: at });
    });
  }

  async upsertMember(input: MemberInput, byId: string | null): Promise<string> {
    let id = input.id ?? '';
    this.mutate(byId, (s, at) => {
      check(validateMember(input, s.members, this.opts.now().getFullYear()));
      const fields = {
        name: input.name.trim(),
        role: input.role,
        birthYear: input.birthYear,
        slot: input.slot,
        color: input.color,
      };
      if (input.id) {
        const m = s.members.find((x) => x.id === input.id);
        if (!m) throw invalid('That person no longer exists.');
        Object.assign(m, fields);
      } else {
        id = this.opts.newId();
        const m: Member = { id, ...fields, createdAt: at };
        s.members.push(m);
      }
    });
    return id;
  }

  async deleteMember(memberId: string, byId: string | null): Promise<void> {
    const by = byId === memberId ? null : byId;
    this.mutate(by, (s, at) => {
      if (!s.members.some((m) => m.id === memberId)) throw invalid('Unknown member.');
      for (const cs of Object.values(s.cardStates)) {
        if (cs.ownerId === memberId) {
          this.event(s, cs.cardId, 'released', memberId, null, by, at);
          cs.ownerId = null;
          cs.ownedSince = null;
          touch(cs, at, by);
        }
        if (cs.updatedBy === memberId) cs.updatedBy = null;
      }
      for (const c of s.checkIns) {
        c.attendees = c.attendees.filter((a) => a !== memberId);
        if (c.createdBy === memberId) c.createdBy = null;
      }
      for (const e of s.events) {
        if (e.fromId === memberId) e.fromId = null;
        if (e.toId === memberId) e.toId = null;
        if (e.byId === memberId) e.byId = null;
      }
      s.members = s.members.filter((m) => m.id !== memberId);
    });
  }

  onRemoteChange(cb: () => void): () => void {
    this.listeners.add(cb);
    const onStorage = (e: StorageEvent) => {
      if (e.key?.startsWith(STATE_KEY_PREFIX)) cb();
    };
    if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
    return () => {
      this.listeners.delete(cb);
      if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
    };
  }


  // --- internals ---

  /** The signed-in family id, or throws 'unauthorized'. */
  private auth(): string {
    const id = this.familyId();
    if (!id) throw new RepoError('unauthorized', 'Please sign in again.');
    return id;
  }

  private registry(): Registry {
    const raw = this.opts.storage.getItem(MOCK_REGISTRY_KEY);
    if (raw) {
      try {
        return JSON.parse(raw) as Registry;
      } catch {
        // fall through and recreate
      }
    }
    const demo: MockFamily = {
      id: this.opts.newId(),
      name: DEMO_FAMILY,
      passphrase: DEMO_PASSPHRASE,
      channel: `mock-${this.opts.newId()}`,
      createdAt: this.opts.now().toISOString(),
    };
    const reg: Registry = { families: [demo], sessions: {}, failures: {}, creations: [] };
    this.saveRegistry(reg);
    this.opts.storage.setItem(mockStateKey(demo.id), JSON.stringify(this.opts.seed()));
    return reg;
  }

  private saveRegistry(reg: Registry) {
    this.opts.storage.setItem(MOCK_REGISTRY_KEY, JSON.stringify(reg));
  }

  private issue(reg: Registry, fam: MockFamily): FamilySession {
    const token = (this.opts.newId() + this.opts.newId()).replace(/-/g, '').slice(0, 64).padEnd(64, '0');
    reg.sessions[token] = fam.id;
    this.saveRegistry(reg);
    return { session: token, familyId: fam.id, familyName: fam.name, channel: fam.channel };
  }

  private load(): AppState {
    const key = mockStateKey(this.auth());
    const raw = this.opts.storage.getItem(key);
    if (raw) {
      try {
        const s = JSON.parse(raw) as AppState;
        // Demo data saved by an older version has no payCents / prefs.
        for (const cs of Object.values(s.cardStates)) cs.payCents ??= null;
        s.prefs ??= [];
        return s;
      } catch {
        // fall through to an empty state
      }
    }
    const fresh = emptyState();
    this.save(fresh);
    return fresh;
  }

  private save(state: AppState) {
    const { family: _family, ...rest } = state;
    void _family;
    this.opts.storage.setItem(mockStateKey(this.auth()), JSON.stringify(rest));
  }

  /** Runs fn on a copy; writes only if it returns anything but false and doesn't throw. */
  private mutate(byId: string | null, fn: (s: AppState, at: string) => void | false) {
    this.auth();
    const s = structuredClone(this.load());
    if (byId !== null && !s.members.some((m) => m.id === byId)) {
      throw invalid('Unknown member; pick who you are again.');
    }
    const at = this.opts.now().toISOString();
    if (fn(s, at) === false) return;
    s.events = s.events.slice(0, 500);
    this.save(s);
  }

  private event(
    s: AppState,
    cardId: string,
    kind: CardEventKind,
    fromId: string | null,
    toId: string | null,
    byId: string | null,
    at: string,
  ) {
    const e: CardEvent = { id: this.opts.newId(), cardId, kind, fromId, toId, byId, at };
    s.events.unshift(e);
  }
}

function cardState(s: AppState, cardId: string, at: string): CardState {
  return (s.cardStates[cardId] ??= {
    cardId,
    ownerId: null,
    ownedSince: null,
    inPlay: null,
    agreedMsc: '',
    notes: '',
    payCents: null,
    updatedAt: at,
    updatedBy: null,
  });
}

function touch(cs: CardState, at: string, byId: string | null) {
  cs.updatedAt = at;
  cs.updatedBy = byId;
}

function memberIds(s: AppState): Set<string> {
  return new Set(s.members.map((m) => m.id));
}

function invalid(message: string) {
  return new RepoError('invalid', message);
}

function check(err: string | null) {
  if (err) throw invalid(err);
}
