/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppState, Member, Repo } from '../repo/types';
import { RepoError } from '../repo/types';

const SESSION_KEY = 'fairplayinator.session';

interface StoredSession {
  passcode: string | null;
  memberId: string | null;
}

function readSession(): StoredSession {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<StoredSession>;
      return { passcode: p.passcode ?? null, memberId: p.memberId ?? null };
    }
  } catch {
    // ignore
  }
  return { passcode: null, memberId: null };
}

function writeSession(s: StoredSession) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(s));
}

export interface Toast {
  id: number;
  kind: 'error' | 'ok';
  text: string;
}

interface SessionValue {
  repo: Repo;
  passcode: string | null;
  state: AppState | null;
  loading: boolean;
  me: Member | null;
  memberById: Record<string, Member>;
  signIn(passcode: string): Promise<boolean>;
  pickMember(id: string): void;
  switchPerson(): void;
  signOut(): void;
  refresh(): Promise<void>;
  /** Run a mutation, refetch, and toast errors. Resolves true on success. */
  run(fn: (repo: Repo) => Promise<unknown>, okText?: string): Promise<boolean>;
  toasts: Toast[];
  dismissToast(id: number): void;
}

const Ctx = createContext<SessionValue | null>(null);

export function SessionProvider({ repo, children }: { repo: Repo; children: ReactNode }) {
  const [session, setSession] = useState<StoredSession>(readSession);
  const [state, setState] = useState<AppState | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const pushToast = useCallback((kind: Toast['kind'], text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 2500);
  }, []);

  const update = useCallback((next: StoredSession) => {
    writeSession(next);
    setSession(next);
  }, []);

  useEffect(() => {
    repo.setPasscode(session.passcode);
  }, [repo, session.passcode]);

  const handleError = useCallback(
    (e: unknown) => {
      if (e instanceof RepoError && (e.code === 'unauthorized' || e.code === 'locked')) {
        update({ passcode: null, memberId: session.memberId });
        setState(null);
      }
      pushToast('error', e instanceof Error ? e.message : 'Something went wrong.');
    },
    [pushToast, update, session.memberId],
  );

  const refresh = useCallback(async () => {
    if (!session.passcode) return;
    repo.setPasscode(session.passcode);
    try {
      setState(await repo.getState());
    } catch (e) {
      handleError(e);
    }
  }, [repo, session.passcode, handleError]);

  useEffect(() => {
    if (!session.passcode) return;
    let cancelled = false;
    repo.setPasscode(session.passcode);
    repo
      .getState()
      .then((s) => !cancelled && setState(s))
      .catch((e) => !cancelled && handleError(e));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo, session.passcode]);

  // Live updates: other clients ping after each change; also refetch on focus/visibility.
  useEffect(() => {
    if (!session.passcode) return;
    const off = repo.onRemoteChange(() => void refresh());
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      off();
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [repo, session.passcode, refresh]);

  const memberById = useMemo(
    () => Object.fromEntries((state?.members ?? []).map((m) => [m.id, m])),
    [state?.members],
  );
  const me = session.memberId ? (memberById[session.memberId] ?? null) : null;

  const value: SessionValue = {
    repo,
    passcode: session.passcode,
    state,
    loading: !!session.passcode && !state,
    me,
    memberById,
    async signIn(passcode) {
      try {
        const ok = await repo.verifyPasscode(passcode);
        if (ok) update({ passcode, memberId: session.memberId });
        return ok;
      } catch (e) {
        handleError(e);
        return false;
      }
    },
    pickMember(id) {
      update({ passcode: session.passcode, memberId: id });
    },
    switchPerson() {
      update({ passcode: session.passcode, memberId: null });
    },
    signOut() {
      update({ passcode: null, memberId: null });
      setState(null);
    },
    refresh,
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
