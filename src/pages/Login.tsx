import { useState, type FormEvent } from 'react';
import { useSession, type LoadError } from '../app/session';
import { Avatar } from '../components/bits';
import { Credit, DemoBanner } from '../components/Layout';
import { MOCK_PASSCODE } from '../repo/mockRepo';
import type { Role } from '../repo/types';
import { ageOf } from '../domain/age';

export function LoginPage() {
  const { passcode, state, loadError } = useSession();
  return (
    <div className="flex min-h-dvh flex-col">
      <DemoBanner />
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10">
        <div className="mb-6 flex flex-col items-center text-center">
          <img src="./favicon.svg" alt="" className="mb-3 h-16 w-16 drop-shadow" />
          <h1 className="font-display text-3xl font-bold tracking-tight">Fairplayinator</h1>
          <p className="mt-1 max-w-xs text-sm text-muted">Sharing the work of running our home, one card at a time.</p>
        </div>
        <div className="card-surface w-full max-w-sm p-5 sm:p-6">
          {!passcode ? (
            <PasscodeStep />
          ) : state ? (
            <WhoStep />
          ) : loadError ? (
            <LoadFailed error={loadError} />
          ) : (
            <p className="text-center text-muted">Loading…</p>
          )}
        </div>
      </div>
      <Credit />
    </div>
  );
}

function PasscodeStep() {
  const { signIn, repo } = useSession();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<'unauthorized' | 'locked' | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    const result = await signIn(value.trim());
    setBusy(false);
    if (result === 'unauthorized' || result === 'locked') setProblem(result);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="label" htmlFor="passcode">
          Family passcode
        </label>
        <input
          id="passcode"
          className="input text-lg"
          type="password"
          autoComplete="current-password"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        {problem === 'unauthorized' && (
          <p className="mt-2 text-sm text-rose-700">That passcode didn&apos;t work. Too many tries locks this network out for 15 minutes.</p>
        )}
        {problem === 'locked' && <p className="mt-2 text-sm font-semibold text-rose-700">Too many tries. Wait 15 minutes and try again.</p>}
      </div>
      <button className="btn-primary w-full py-2.5 text-base" disabled={busy || !value.trim()}>
        {busy ? 'Checking…' : 'Come on in'}
      </button>
      {repo.mode === 'mock' && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-center text-sm text-amber-900">
          Demo passcode: <code className="font-bold">{MOCK_PASSCODE}</code>
        </p>
      )}
    </form>
  );
}

function LoadFailed({ error }: { error: LoadError }) {
  const { retryLoad, signOut } = useSession();
  if (error.kind === 'locked') {
    return (
      <div className="space-y-3 text-center">
        <h2 className="h-section">Locked for now</h2>
        <p className="text-sm text-muted">
          There were too many wrong passcodes recently. Your saved passcode is kept; try again in about 15 minutes.
        </p>
        <button className="btn-primary w-full" onClick={retryLoad}>
          Try again
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-3 text-center">
      <h2 className="h-section">Couldn&apos;t load the family&apos;s data</h2>
      <p className="text-sm text-muted">
        Check your connection. If nobody has opened the app for a week or so, the free Supabase project may be paused: someone with
        the Supabase login needs to open the dashboard and press Restore project.
      </p>
      <p className="rounded-lg bg-stone-100 px-2 py-1 text-xs break-words text-muted">{error.message}</p>
      <button className="btn-primary w-full" onClick={retryLoad}>
        Retry
      </button>
      <button className="btn-ghost w-full text-xs" onClick={signOut}>
        Sign out
      </button>
    </div>
  );
}

function WhoStep() {
  const { state, pickMember, signOut } = useSession();
  const members = state?.members ?? [];
  return (
    <div>
      <h2 className="h-section mb-1">Who are you?</h2>
      <p className="mb-4 text-sm text-muted">This device will remember you. You can switch any time.</p>
      {members.length === 0 ? (
        <FirstMember />
      ) : (
        <ul className="grid grid-cols-2 gap-2">
          {members.map((m) => {
            const age = ageOf(m);
            return (
              <li key={m.id}>
                <button
                  className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-white px-3 py-3 text-left transition hover:border-brand hover:bg-brand-soft/40"
                  onClick={() => pickMember(m.id)}
                >
                  <Avatar member={m} size={34} />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{m.name}</span>
                    <span className="block text-xs capitalize text-muted">
                      {m.role}
                      {age !== null ? `, about ${age}` : ''}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <button className="btn-ghost mt-4 w-full text-xs" onClick={signOut}>
        Use a different passcode
      </button>
    </div>
  );
}

function FirstMember() {
  const { run, pickMember } = useSession();
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('parent');

  async function submit(e: FormEvent) {
    e.preventDefault();
    let id = '';
    const ok = await run(async (repo) => {
      id = await repo.upsertMember({ name, role, birthYear: null, slot: role === 'parent' ? 'p1' : null, color: '#b45309' }, null);
    });
    if (ok && id) pickMember(id);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="rounded-xl bg-brand-soft px-3 py-2 text-sm">Nobody is set up yet. Add yourself first; everyone else goes in on the Family page.</p>
      <div>
        <label className="label" htmlFor="first-name">
          Your name
        </label>
        <input id="first-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="first-role">
          Role
        </label>
        <select id="first-role" className="input" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          <option value="parent">Parent</option>
          <option value="adult">Adult</option>
        </select>
      </div>
      <button className="btn-primary w-full" disabled={!name.trim()}>
        Add me
      </button>
    </form>
  );
}
