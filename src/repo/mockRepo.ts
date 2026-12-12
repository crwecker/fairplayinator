// MOCK MODE: a localStorage-backed Repo used when VITE_SUPABASE_URL is unset (local dev,
// tests, screenshots). Mirrors the SQL functions' rules so behaviour matches production.

import type {
  AppState,
  BaselineShare,
  CardEvent,
  CardEventKind,
  CardState,
  CheckInInput,
  Member,
  MemberInput,
  Repo,
  VerifyResult,
} from './types';
import { RepoError } from './types';
import { cardsById } from '../data/cards';
import {
  normalizeShares,
  validateCardId,
  validateCardPay,
  validateCheckIn,
  validateMember,
  validateShares,
  validateText,
} from '../domain/validation';

export const MOCK_PASSCODE = 'demo';
export const MOCK_STORAGE_KEY = 'fairplayinator.mock.v1';
const LOCK_AFTER = 10;
const LOCK_WINDOW_MS = 15 * 60 * 1000;

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface MockRepoOptions {
  storage: KeyValueStore;
  /** Builds the initial state when storage is empty. */
  seed: () => AppState;
  now?: () => Date;
  newId?: () => string;
}

export function emptyState(): AppState {
  return { members: [], cardStates: {}, baselines: {}, events: [], checkIns: [] };
}

export class MockRepo implements Repo {
  readonly mode = 'mock' as const;
  private passcode: string | null = null;
  private readonly opts: Required<MockRepoOptions>;
  private listeners = new Set<() => void>();
  private failures: number[] = [];

  constructor(opts: MockRepoOptions) {
    this.opts = {
      now: () => new Date(),
      newId: () => crypto.randomUUID(),
      ...opts,
    };
  }

  setPasscode(passcode: string | null): void {
    this.passcode = passcode;
  }

  /** Same limits as fp__check_passcode (per browser here: 10 failures in 15 minutes). */
  async verifyPasscode(passcode: string): Promise<VerifyResult> {
    const now = this.opts.now().getTime();
    this.failures = this.failures.filter((t) => now - t < LOCK_WINDOW_MS);
    if (this.failures.length >= LOCK_AFTER) return 'locked';
    if (passcode === MOCK_PASSCODE) return 'ok';
    this.failures.push(now);
    return 'unauthorized';
  }

  async getState(): Promise<AppState> {
    this.auth();
    return structuredClone(this.load());
  }

  async dealCard(cardId: string, toId: string, byId: string): Promise<void> {
    this.mutate(byId, (s, at) => {
      check(validateCardId(cardId));
      if (cardsById[cardId]?.expected) throw invalid('Expected cards belong to everyone and are not dealt.');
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

  async saveBaseline(cardId: string, shares: BaselineShare[], isPlaceholder: boolean, byId: string): Promise<void> {
    this.mutate(byId, (s, at) => {
      check(validateCardId(cardId) ?? validateShares(shares, memberIds(s)));
      s.baselines[cardId] = { cardId, isPlaceholder, shares: normalizeShares(shares).map((x) => ({ ...x })), updatedAt: at };
      this.event(s, cardId, 'baseline-updated', null, null, byId, at);
    });
  }

  async seedBaselines(mapping: Record<string, BaselineShare[]>, byId: string | null): Promise<number> {
    let inserted = 0;
    this.mutate(byId, (s, at) => {
      const ids = memberIds(s);
      for (const [cardId, shares] of Object.entries(mapping)) {
        check(validateCardId(cardId) ?? validateShares(shares, ids));
      }
      for (const [cardId, shares] of Object.entries(mapping)) {
        if (s.baselines[cardId]) continue;
        s.baselines[cardId] = { cardId, isPlaceholder: true, shares: normalizeShares(shares), updatedAt: at };
        this.event(s, cardId, 'baseline-updated', null, null, byId, at);
        inserted++;
      }
      if (inserted === 0) return false;
    });
    return inserted;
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
      for (const b of Object.values(s.baselines)) {
        if (b.shares.some((x) => x.memberId === memberId)) {
          b.shares = b.shares.filter((x) => x.memberId !== memberId);
          b.isPlaceholder = true;
          b.updatedAt = at;
          // Nothing left: back to "not recorded yet" rather than a deliberate "nobody".
          if (b.shares.length === 0) delete s.baselines[b.cardId];
        }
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
      if (e.key === MOCK_STORAGE_KEY) cb();
    };
    if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
    return () => {
      this.listeners.delete(cb);
      if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
    };
  }

  /** Test/demo helper: replace the whole stored state. */
  replaceState(state: AppState): void {
    this.save(state);
  }

  // --- internals ---

  private auth() {
    if (this.passcode !== MOCK_PASSCODE) throw new RepoError('unauthorized', 'Wrong passcode.');
  }

  private load(): AppState {
    const raw = this.opts.storage.getItem(MOCK_STORAGE_KEY);
    if (raw) {
      try {
        const s = JSON.parse(raw) as AppState;
        // Demo data saved by an older version has no payCents.
        for (const cs of Object.values(s.cardStates)) cs.payCents ??= null;
        return s;
      } catch {
        // fall through to reseed
      }
    }
    const seeded = this.opts.seed();
    this.save(seeded);
    return seeded;
  }

  private save(state: AppState) {
    this.opts.storage.setItem(MOCK_STORAGE_KEY, JSON.stringify(state));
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
