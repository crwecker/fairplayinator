import { useState, type FormEvent } from 'react';
import { useSession, type LoadError } from '../app/session';
import { Avatar } from '../components/bits';
import { Credit, DemoBanner } from '../components/Layout';
import { DEMO_FAMILY, DEMO_PASSPHRASE } from '../repo/mockRepo';
import { ROLES, type NewFamilyMember, type Role } from '../repo/types';
import { ageOf } from '../domain/age';
import { MAX_FIRST_MEMBERS, MIN_PASSPHRASE, validateNewFamily } from '../domain/validation';

const PALETTE = ['#2563eb', '#db2777', '#7c3aed', '#059669', '#0891b2', '#ea580c', '#ca8a04', '#dc2626', '#4f46e5', '#65a30d'];
const isKid = (role: Role) => role === 'teen' || role === 'child';

export function LoginPage() {
  const { signedIn, state, loadError, mode, probeError } = useSession();
  const [starting, setStarting] = useState(false);

  let body;
  if (signedIn) {
    body = state ? <WhoStep /> : loadError ? <LoadFailed error={loadError} /> : <p className="text-center text-muted">Loading…</p>;
  } else if (mode === null) {
    body = probeError ? <ProbeFailed message={probeError} /> : <p className="text-center text-muted">Loading…</p>;
  } else if (mode === 'passcode') {
    body = <PasscodeStep />;
  } else {
    body = starting ? <StartFamily onCancel={() => setStarting(false)} /> : <FamilyStep onStart={() => setStarting(true)} />;
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <DemoBanner />
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10">
        <div className="mb-6 flex flex-col items-center text-center">
          <img src="./favicon.svg" alt="" className="mb-3 h-16 w-16 drop-shadow" />
          <h1 className="font-display text-3xl font-bold tracking-tight">Fairplayinator</h1>
          <p className="mt-1 max-w-xs text-sm text-muted">Sharing the work of running a home, one card at a time.</p>
        </div>
        <div className={`card-surface w-full p-5 sm:p-6 ${starting && !signedIn ? 'max-w-lg' : 'max-w-sm'}`}>{body}</div>
      </div>
      <Credit />
    </div>
  );
}

function FamilyStep({ onStart }: { onStart: () => void }) {
  const { signInFamily, repo, familyName } = useSession();
  const [name, setName] = useState(familyName ?? '');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<'unauthorized' | 'locked' | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    const result = await signInFamily(name.trim(), pass);
    setBusy(false);
    if (result === 'unauthorized' || result === 'locked') setProblem(result);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="label" htmlFor="family-name">
          Family name
        </label>
        <input id="family-name" className="input text-lg" autoComplete="username" autoFocus={!name} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="family-pass">
          Passphrase
        </label>
        <input
          id="family-pass"
          className="input text-lg"
          type="password"
          autoComplete="current-password"
          autoFocus={!!name}
          value={pass}
          onChange={(e) => setPass(e.target.value)}
        />
        {problem === 'unauthorized' && (
          <p className="mt-2 text-sm text-rose-700">That family name and passphrase don&apos;t match. Too many tries locks it for 15 minutes.</p>
        )}
        {problem === 'locked' && <p className="mt-2 text-sm font-semibold text-rose-700">Too many tries. Wait 15 minutes and try again.</p>}
      </div>
      <button className="btn-primary w-full py-2.5 text-base" disabled={busy || !name.trim() || !pass}>
        {busy ? 'Checking…' : 'Come on in'}
      </button>
      {repo.mode === 'mock' && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-center text-sm text-amber-900">
          Demo family: <code className="font-bold">{DEMO_FAMILY}</code>, passphrase <code className="font-bold">{DEMO_PASSPHRASE}</code>
        </p>
      )}
      <p className="text-center text-sm text-muted">
        New here?{' '}
        <button type="button" className="font-semibold text-brand hover:underline" onClick={onStart}>
          Start a new family
        </button>
      </p>
    </form>
  );
}

interface DraftMember {
  name: string;
  role: Role;
  birthYear: string;
}

function toMembers(drafts: DraftMember[]): NewFamilyMember[] {
  return drafts
    .filter((d) => d.name.trim())
    .map((d, i) => ({
      name: d.name.trim(),
      role: d.role,
      birthYear: isKid(d.role) && d.birthYear ? Number(d.birthYear) : null,
      color: PALETTE[i % PALETTE.length],
    }));
}

function StartFamily({ onCancel }: { onCancel: () => void }) {
  const { createFamily } = useSession();
  const [name, setName] = useState('');
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [people, setPeople] = useState<DraftMember[]>([
    { name: '', role: 'parent', birthYear: '' },
    { name: '', role: 'child', birthYear: '' },
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const members = toMembers(people);
  const mismatch = pass2.length > 0 && pass !== pass2;
  const localError = validateNewFamily({ name, passphrase: pass, members });

  function setPerson(i: number, patch: Partial<DraftMember>) {
    setPeople((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (localError || pass !== pass2) return;
    setBusy(true);
    setError(null);
    const r = await createFamily({ name: name.trim(), passphrase: pass, members });
    setBusy(false);
    if (r && !r.ok) setError(r.message);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <h2 className="h-section">Start a new family</h2>
        <p className="text-sm text-muted">Your family gets its own private deck, chores and history.</p>
      </div>
      <div>
        <label className="label" htmlFor="new-family-name">
          Family name
        </label>
        <input id="new-family-name" className="input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <p className="mt-1 text-xs text-muted">Everyone types this to sign in, so keep it short.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="new-pass">
            Passphrase
          </label>
          <input id="new-pass" className="input" type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="new-pass2">
            Passphrase again
          </label>
          <input id="new-pass2" className="input" type="password" autoComplete="new-password" value={pass2} onChange={(e) => setPass2(e.target.value)} />
        </div>
        <p className="text-xs text-muted sm:col-span-2">
          At least {MIN_PASSPHRASE} characters. Three or four unrelated words are easy for kids to type and hard to guess.
          {mismatch && <span className="font-semibold text-rose-700"> The two don&apos;t match.</span>}
        </p>
      </div>
      <fieldset>
        <legend className="label">Who&apos;s in the family (at least one parent)</legend>
        <ul className="space-y-2">
          {people.map((p, i) => (
            <li key={i} className="grid grid-cols-[1fr_6.5rem_2.25rem] gap-2 sm:grid-cols-[1fr_7rem_6rem_2.25rem]">
              <input className="input" placeholder="Name" aria-label={`Person ${i + 1} name`} maxLength={40} value={p.name} onChange={(e) => setPerson(i, { name: e.target.value })} />
              <select className="input capitalize" aria-label={`Person ${i + 1} role`} value={p.role} onChange={(e) => setPerson(i, { role: e.target.value as Role })}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn-ghost px-0 text-lg sm:col-start-4"
                aria-label={`Remove person ${i + 1}`}
                title="Remove"
                onClick={() => setPeople((ps) => ps.filter((_, j) => j !== i))}
                disabled={people.length === 1}
              >
                ×
              </button>
              {isKid(p.role) && (
                <input
                  className="input col-span-3 sm:col-span-1 sm:col-start-3 sm:row-start-1"
                  type="number"
                  inputMode="numeric"
                  placeholder="Birth year"
                  aria-label={`Person ${i + 1} birth year`}
                  value={p.birthYear}
                  onChange={(e) => setPerson(i, { birthYear: e.target.value })}
                />
              )}
            </li>
          ))}
        </ul>
        {people.length < MAX_FIRST_MEMBERS && (
          <button type="button" className="btn-ghost mt-2 px-2 text-sm" onClick={() => setPeople((ps) => [...ps, { name: '', role: 'child', birthYear: '' }])}>
            + Add a person
          </button>
        )}
        <p className="mt-1 text-xs text-muted">You can add more people later. Birth years (kids only) drive the age hints.</p>
      </fieldset>
      {(error || (localError && name && pass && members.length > 0)) && (
        <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{error ?? localError}</p>
      )}
      <div className="flex gap-2">
        <button type="button" className="btn-ghost" onClick={onCancel}>
          Back to sign in
        </button>
        <button className="btn-primary flex-1" disabled={busy || !!localError || pass !== pass2}>
          {busy ? 'Creating…' : 'Create family'}
        </button>
      </div>
    </form>
  );
}

function PasscodeStep() {
  const { signIn } = useSession();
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
        <input id="passcode" className="input text-lg" type="password" autoComplete="current-password" autoFocus value={value} onChange={(e) => setValue(e.target.value)} />
        {problem === 'unauthorized' && (
          <p className="mt-2 text-sm text-rose-700">That passcode didn&apos;t work. Too many tries locks this network out for 15 minutes.</p>
        )}
        {problem === 'locked' && <p className="mt-2 text-sm font-semibold text-rose-700">Too many tries. Wait 15 minutes and try again.</p>}
      </div>
      <button className="btn-primary w-full py-2.5 text-base" disabled={busy || !value.trim()}>
        {busy ? 'Checking…' : 'Come on in'}
      </button>
      <p className="rounded-xl bg-stone-100 px-3 py-2 text-center text-xs text-muted">
        Multi-family isn&apos;t enabled yet: run <code>supabase/migrations/0004_multi_family.sql</code>.
      </p>
    </form>
  );
}

function ProbeFailed({ message }: { message: string }) {
  const { retryProbe } = useSession();
  return (
    <div className="space-y-3 text-center">
      <h2 className="h-section">Couldn&apos;t reach the server</h2>
      <p className="text-sm text-muted">
        Check your connection. If nobody has opened the app for a week or so, the free Supabase project may be paused: someone with
        the Supabase login needs to open the dashboard and press Restore project.
      </p>
      <p className="rounded-lg bg-stone-100 px-2 py-1 text-xs break-words text-muted">{message}</p>
      <button className="btn-primary w-full" onClick={retryProbe}>
        Retry
      </button>
    </div>
  );
}

function LoadFailed({ error }: { error: LoadError }) {
  const { retryLoad, signOut } = useSession();
  if (error.kind === 'locked') {
    return (
      <div className="space-y-3 text-center">
        <h2 className="h-section">Locked for now</h2>
        <p className="text-sm text-muted">There were too many wrong tries recently. You&apos;re still signed in; try again in about 15 minutes.</p>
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
  const { state, pickMember, signOut, familyName, mode } = useSession();
  const members = state?.members ?? [];
  const [adding, setAdding] = useState(false);
  return (
    <div>
      {familyName && <p className="text-sm font-semibold text-brand">{familyName}</p>}
      <h2 className="h-section mb-1">Who are you?</h2>
      <p className="mb-4 text-sm text-muted">This device will remember you. You can switch any time.</p>
      {members.length === 0 ? (
        <AddPerson first onAdded={pickMember} />
      ) : (
        <>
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
          {adding ? (
            <div className="mt-3 rounded-xl bg-cream p-3">
              <AddPerson onAdded={pickMember} onCancel={() => setAdding(false)} />
            </div>
          ) : (
            <button className="btn-secondary mt-3 w-full" onClick={() => setAdding(true)}>
              + Add someone
            </button>
          )}
        </>
      )}
      <button className="btn-ghost mt-4 w-full text-xs" onClick={signOut}>
        {mode === 'family' ? 'Sign in to a different family' : 'Use a different passcode'}
      </button>
    </div>
  );
}

/** Inline "add a person" (also used for the very first person in an empty family). */
function AddPerson({ first, onAdded, onCancel }: { first?: boolean; onAdded: (id: string) => void; onCancel?: () => void }) {
  const { run, state } = useSession();
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>(first ? 'parent' : 'child');
  const [birthYear, setBirthYear] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    let id = '';
    const color = PALETTE[(state?.members.length ?? 0) % PALETTE.length];
    const ok = await run(async (repo) => {
      id = await repo.upsertMember({ name, role, birthYear: isKid(role) && birthYear ? Number(birthYear) : null, slot: null, color }, null);
    });
    if (ok && id) onAdded(id);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      {first && <p className="rounded-xl bg-brand-soft px-3 py-2 text-sm">Nobody is set up yet. Add yourself first; everyone else can be added later.</p>}
      <div className="grid grid-cols-[1fr_7rem] gap-2">
        <div>
          <label className="label" htmlFor="add-name">
            Name
          </label>
          <input id="add-name" className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <div>
          <label className="label" htmlFor="add-role">
            Role
          </label>
          <select id="add-role" className="input capitalize" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
      </div>
      {isKid(role) && (
        <div>
          <label className="label" htmlFor="add-year">
            Birth year
          </label>
          <input id="add-year" className="input" type="number" inputMode="numeric" value={birthYear} onChange={(e) => setBirthYear(e.target.value)} />
        </div>
      )}
      <div className="flex gap-2">
        {onCancel && (
          <button type="button" className="btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button className="btn-primary flex-1" disabled={!name.trim()}>
          {first ? 'Add me' : 'Add and continue'}
        </button>
      </div>
    </form>
  );
}
