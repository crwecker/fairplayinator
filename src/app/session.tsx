/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Card } from '../data/types';
import type { AppState, AuthMode, CreateFamilyResult, Credential, Member, NewFamilyInput, Repo, VerifyResult } from '../repo/types';
import { RepoError } from '../repo/types';
import { familyDeck } from '../domain/familyDeck';
import { trailingThrottle } from './throttle';

const SESSION_KEY = 'fairplayinator.session';

/**
 * What this device remembers. Family mode (0004+): a session token, the family's name and
 * its realtime channel. Legacy mode (before 0004): the family passcode. Plus who you are.
 */
interface StoredSession {
  token: string | null;
  channel: string | null;
  familyId: string | null;
  familyName: string | null;
  passcode: string | null;
  memberId: string | null;
}

const EMPTY: StoredSession = { token: null, channel: null, familyId: null, familyName: null, passcode: null, memberId: null };

function readSession(): StoredSession {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) return { ...EMPTY, ...(JSON.parse(raw) as Partial<StoredSession>) };
  } catch {
    // ignore
  }
  return { ...EMPTY };
}

function credentialFor(mode: AuthMode | null, s: StoredSession): Credential | null {
  if (mode === 'family' && s.token) return { kind: 'session', token: s.token, channel: s.channel };
  if (mode === 'passcode' && s.passcode) return { kind: 'passcode', passcode: s.passcode };
  return null;
}

function writeSession(s: StoredSession) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(s));
}

export interface Toast {
  id: number;
  kind: 'error' | 'ok';
  text: string;
  /** Optional action button, e.g. Undo. */
  action?: { label: string; run: () => void };
}

export interface LoadError {
  kind: 'locked' | 'failed';
  message: string;
}

const LOCKED_TEXT = 'Too many tries. Wait 15 minutes and try again.';

interface SessionValue {
  repo: Repo;
  /** null while probing the server (or when the probe failed; see probeError). */
  mode: AuthMode | null;
  /** Set when the server couldn't be reached to choose the sign-in mode. */
  probeError: string | null;
  retryProbe(): void;
  signedIn: boolean;
  familyName: string | null;
  /** Family-only features (favorites/hide, ...) need migration 0004; off in passcode mode. */
  familyFeatures: boolean;
  state: AppState | null;
  /** The family's deck: built-in cards with their changes, plus cards they added. */
  cards: Card[];
  cardsById: Record<string, Card>;
  loading: boolean;
  me: Member | null;
  memberById: Record<string, Member>;
  /** Legacy (before 0004): sign in with the family passcode. */
  signIn(passcode: string): Promise<VerifyResult | 'error'>;
  /** Family name + passphrase. */
  signInFamily(familyName: string, passphrase: string): Promise<VerifyResult | 'error'>;
  /** Start a new family and sign in to it. */
  createFamily(input: NewFamilyInput): Promise<CreateFamilyResult | null>;
  /** Set when the state couldn't be loaded: 'locked' (too many tries; passcode kept) or a failure. */
  loadError: LoadError | null;
  retryLoad(): void;
  pickMember(id: string): void;
  switchPerson(): void;
  signOut(): Promise<void>;
  refresh(): Promise<void>;
  /** Run a mutation, refetch, and toast errors. Resolves true on success. */
  run(fn: (repo: Repo) => Promise<unknown>, okText?: string): Promise<boolean>;
  toasts: Toast[];
  dismissToast(id: number): void;
  /** Show a message, optionally with an action button (e.g. Undo). */
  notify(text: string, action?: Toast['action']): void;
}

const Ctx = createContext<SessionValue | null>(null);

export function SessionProvider({ repo, children }: { repo: Repo; children: ReactNode }) {
  const [session, setSession] = useState<StoredSession>(readSession);
  const [mode, setMode] = useState<AuthMode | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [probeAttempt, setProbeAttempt] = useState(0);
  const [state, setState] = useState<AppState | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [loadError, setLoadError] = useState<LoadError | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const toastId = useRef(0);

  const pushToast = useCallback((kind: Toast['kind'], text: string, action?: Toast['action']) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, kind, text, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 7000 : kind === 'error' ? 6000 : 2500);
  }, []);

  const update = useCallback((next: StoredSession) => {
    writeSession(next);
    setSession(next);
  }, []);

  // Which sign-in does the server support? (0004 = families; before that, a passcode.)
  useEffect(() => {
    let alive = true;
    repo
      .authMode()
      .then((m) => {
        if (!alive) return;
        setMode(m);
        // Credentials from the other mode are stale: drop them quietly (e.g. the old
        // passcode once 0004 has run; everyone signs in once with the family name).
        setSession((cur) => {
          const stale = (m === 'family' && cur.passcode) || (m === 'passcode' && cur.token);
          if (!stale) return cur;
          const next = m === 'family' ? { ...cur, passcode: null } : { ...cur, token: null, channel: null, familyId: null };
          writeSession(next);
          return next;
        });
      })
      .catch((e) => {
        // Don't guess the mode: stay undecided and let the person retry.
        if (alive) setProbeError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      alive = false;
    };
  }, [repo, probeAttempt]);

  const credential = credentialFor(mode, session);
  const authKey = credential ? (credential.kind === 'session' ? credential.token : credential.passcode) : null;

  useEffect(() => {
    repo.setCredential(credentialFor(mode, session));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo, mode, authKey, session.channel]);

  // Only a rejected credential signs you out. 'locked' keeps it: the lock is temporary
  // and the passphrase may well be right.
  const handleError = useCallback(
    (e: unknown) => {
      if (e instanceof RepoError && e.code === 'unauthorized') {
        setSession((cur) => {
          const next = { ...cur, token: null, channel: null, passcode: null };
          writeSession(next);
          return next;
        });
        setState(null);
      }
      pushToast('error', e instanceof RepoError && e.code === 'locked' ? LOCKED_TEXT : e instanceof Error ? e.message : 'Something went wrong.');
    },
    [pushToast],
  );

  // Keep the stored family name in step with the server (it can be renamed).
  // Same for the realtime channel: it's rotated when the passphrase changes.
  const loadedState = useCallback((s: AppState) => {
    setState(s);
    const fam = s.family;
    if (fam)
      setSession((cur) => {
        if (!cur.token || (cur.familyName === fam.name && cur.channel === fam.channel)) return cur;
        const next = { ...cur, familyName: fam.name, channel: fam.channel };
        writeSession(next);
        return next;
      });
  }, []);

  const refresh = useCallback(async () => {
    if (!authKey) return;
    try {
      loadedState(await repo.getState());
    } catch (e) {
      handleError(e);
    }
  }, [repo, authKey, handleError, loadedState]);

  useEffect(() => {
    if (!authKey) return;
    let cancelled = false;
    repo.setCredential(credentialFor(mode, session));
    repo
      .getState()
      .then((s) => {
        if (cancelled) return;
        setLoadError(null);
        loadedState(s);
      })
      .catch((e) => {
        if (cancelled) return;
        if (e instanceof RepoError && e.code === 'unauthorized') handleError(e);
        else if (e instanceof RepoError && e.code === 'locked') setLoadError({ kind: 'locked', message: LOCKED_TEXT });
        else setLoadError({ kind: 'failed', message: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo, authKey, loadAttempt]);


  // Keep the latest refresh in a ref so the subscription below depends only on the
  // repo and credential (switching person must not tear it down and drop a pending refetch).
  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  // Live updates: other clients ping after each change; also refetch on focus/visibility.
  useEffect(() => {
    if (!authKey) return;
    // Pings can arrive in bursts (e.g. a seed); refetch at most once per 2s, trailing.
    const throttled = trailingThrottle(() => void refreshRef.current(), 2000);
    const off = repo.onRemoteChange(throttled.call);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshRef.current();
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      off();
      throttled.cancel();
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [repo, authKey]);

  const memberById = useMemo(
    () => Object.fromEntries((state?.members ?? []).map((m) => [m.id, m])),
    [state?.members],
  );
  const cardStates = state?.cardStates;
  const cards = useMemo(() => familyDeck(cardStates ?? {}), [cardStates]);
  const cardsById = useMemo(() => Object.fromEntries(cards.map((c) => [c.id, c])), [cards]);
  const me = session.memberId ? (memberById[session.memberId] ?? null) : null;

  function startFamilySession(r: { session: string; channel: string; familyId: string; familyName: string }) {
    setLoadError(null);
    setState(null);
    update({
      ...EMPTY,
      token: r.session,
      channel: r.channel,
      familyId: r.familyId,
      familyName: r.familyName,
      // Same family as before on this device: remember who you were.
      memberId: r.familyId === session.familyId ? session.memberId : null,
    });
  }

  const value: SessionValue = {
    repo,
    mode,
    probeError: mode ? null : probeError,
    retryProbe() {
      setProbeError(null);
      setProbeAttempt((n) => n + 1);
    },
    signedIn: !!authKey,
    familyName: mode === 'family' ? session.familyName : null,
    familyFeatures: mode === 'family',
    state,
    cards,
    cardsById,
    loading: !!authKey && !state,
    me,
    memberById,
    async signIn(passcode) {
      try {
        const result = await repo.verifyPasscode(passcode);
        if (result === 'ok') {
          setLoadError(null);
          update({ ...session, passcode });
        }
        return result;
      } catch (e) {
        handleError(e);
        return 'error';
      }
    },
    async signInFamily(familyName, passphrase) {
      try {
        const r = await repo.familyLogin(familyName, passphrase);
        if (!r.ok) return r.error;
        startFamilySession(r);
        return 'ok';
      } catch (e) {
        handleError(e);
        return 'error';
      }
    },
    async createFamily(input) {
      try {
        const r = await repo.createFamily(input);
        if (r.ok) startFamilySession(r);
        return r;
      } catch (e) {
        handleError(e);
        return null;
      }
    },
    loadError,
    pickMember(id) {
      update({ ...session, memberId: id });
    },
    switchPerson() {
      update({ ...session, memberId: null });
    },
    async signOut() {
      try {
        await repo.logout();
      } catch {
        // signing out locally is what matters
      }
      repo.setCredential(null);
      update({ ...EMPTY, familyName: session.familyName });
      setState(null);
    },
    refresh,
    retryLoad() {
      setLoadError(null);
      setLoadAttempt((n) => n + 1);
    },
    async run(fn, okText) {
      try {
        await fn(repo);
        if (okText) pushToast('ok', okText);
        await refresh();
        return true;
      } catch (e) {
        handleError(e);
        return false;
      }
    },
    toasts,
    notify(text, action) {
      pushToast('ok', text, action);
    },
    dismissToast(id) {
      setToasts((t) => t.filter((x) => x.id !== id));
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside SessionProvider');
  return v;
}

/** For pages behind the login gate: state and me are guaranteed. */
export function useApp() {
  const s = useSession();
  if (!s.state || !s.me) throw new Error('useApp before sign-in');
  return { ...s, state: s.state, me: s.me };
}
