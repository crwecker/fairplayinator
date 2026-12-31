import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useApp } from '../app/session';
import { Avatar, Empty, Section } from '../components/bits';
import { StarButton } from '../components/PrefButtons';
import { SwipeRow } from '../components/SwipeRow';
import { choreKey, starredFirst } from '../domain/prefs';
import { RepoError, type Member } from '../repo/types';
import { choresRepoFor } from './createChoresRepo';
import { todayIso, weekRange } from './earnings';
import { ChoresUnavailableError, type Chore, type ChoreTotals, type ChoresRepo, type ChoresState } from './types';
import { fmtCents, MAX_CHORE_NAME, parseDollars, validateChore } from './validation';

const kidRole = (m: Member) => m.role === 'teen' || m.role === 'child';

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : 'Something went wrong.';
}

/** Loads chores and refetches on the shared "changed" ping and on focus. */
function useChores(chores: ChoresRepo) {
  const { repo } = useApp();
  const [data, setData] = useState<ChoresState | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await chores.getChores(weekRange().start));
      setError(null);
    } catch (e) {
      if (e instanceof ChoresUnavailableError) setUnavailable(true);
      else setError(errorText(e));
    }
  }, [chores]);

  useEffect(() => {
    let alive = true;
    chores
      .getChores(weekRange().start)
      .then((s) => alive && setData(s))
      .catch((e) => {
        if (!alive) return;
        if (e instanceof ChoresUnavailableError) setUnavailable(true);
        else setError(errorText(e));
      });
    const off = repo.onRemoteChange(() => void load());
    const onFocus = () => document.visibilityState === 'visible' && void load();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      alive = false;
      off();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [chores, repo, load]);

  return { data, unavailable, error, reload: load };
}

interface UndoInfo {
  text: string;
  run: () => Promise<unknown>;
}

export function ChoresPage() {
  const { repo, me, state, memberById, familyFeatures } = useApp();
  const chores = useMemo(() => choresRepoFor(repo), [repo]);
  const { data, unavailable, error, reload } = useChores(chores);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [undo, setUndo] = useState<UndoInfo | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);
  const [adding, setAdding] = useState(false);
  const isParent = me.role === 'parent';

  /** Run a chores mutation; on success reload. Returns the result or undefined on failure. */
  const act = useCallback(
    async <T,>(fn: () => Promise<T>, okText?: string): Promise<T | undefined> => {
      setBusy(true);
      try {
        const r = await fn();
        if (okText) setMsg({ kind: 'ok', text: okText });
        await reload();
        return r;
      } catch (e) {
        setMsg({ kind: 'error', text: e instanceof RepoError || e instanceof Error ? e.message : 'Something went wrong.' });
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [reload],
  );

  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), msg.kind === 'error' ? 6000 : 2500);
    return () => clearTimeout(t);
  }, [msg]);

  useEffect(() => () => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
  }, []);

  async function logIt(chore: Chore, memberId: string, doneOn: string, note: string) {
    const id = await act(() => chores.logChore({ choreId: chore.id, memberId, doneOn, note }, me.id));
    if (!id) return false;
    const who = memberId === me.id ? 'you' : (memberById[memberId]?.name ?? 'them');
    offerUndo(`Logged ${chore.name} for ${who} (+${fmtCents(chore.priceCents)})`, () => chores.deleteChoreLog(id, me.id));
    return true;
  }

  function offerUndo(text: string, run: () => Promise<unknown>) {
    setUndo({ text, run });
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndo(null), 7000);
  }

  async function undoLast() {
    if (!undo) return;
    const { run } = undo;
    setUndo(null);
    await act(run, 'Undone');
  }

  /** "Delete" a chore = archive it (parents only): off the list, history kept, restorable. */
  async function deleteChore(chore: Chore) {
    const ok = await act(async () => {
      await chores.setChoreArchived(chore.id, true, me.id);
      return true;
    });
    if (ok) offerUndo(`${chore.name} deleted`, () => chores.setChoreArchived(chore.id, false, me.id));
  }

  if (unavailable) {
    return (
      <div className="space-y-4">
        <h1 className="h-page">Chores</h1>
        <div className="rounded-2xl border border-dashed border-amber-400 bg-amber-50 p-4 text-sm text-amber-950">
          Run <code className="font-semibold">supabase/migrations/0003_chores.sql</code> in the Supabase SQL editor to turn on chores.
          The rest of the app works without it.
        </div>
      </div>
    );
  }

  const visibleChores = starredFirst((data?.chores ?? []).filter((c) => !c.archived), state, me.id);
  const deletedChores = (data?.chores ?? []).filter((c) => c.archived);
  const canDelete = isParent;
  const choreById = Object.fromEntries((data?.chores ?? []).map((c) => [c.id, c]));
  const totalsById = Object.fromEntries((data?.totals ?? []).map((t) => [t.memberId, t]));
  const earners = state.members.filter((m) => kidRole(m) || (totalsById[m.id]?.logCount ?? 0) > 0);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="h-page">Chores</h1>
        <p className="mt-1 max-w-2xl text-muted">
          Paid one-off jobs outside the card deck. Pick one, do it, tap <strong>I did this</strong>. Each time earns the price shown.
        </p>
      </div>

      {error && !data && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {!data && !error && <p className="text-muted">Loading chores…</p>}

      {data && (
        <>
          <Section title="Earnings" action={<span className="text-xs text-muted">Week of {fmtWeek()}</span>}>
            {earners.length === 0 ? (
              <Empty>No kids on the roster yet.</Empty>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {earners.map((m) => (
                  <EarningsCard
                    key={m.id}
                    member={m}
                    totals={totalsById[m.id]}
                    isParent={isParent}
                    busy={busy}
                    onPay={(expected, note) => act(() => chores.markChoresPaid(m.id, expected, note, me.id), `Paid ${m.name}`)}
                  />
                ))}
              </ul>
            )}
          </Section>

          <Section
            title="Pick a chore"
            action={
              <button className="btn-secondary px-3 py-1.5" onClick={() => setAdding((a) => !a)} aria-expanded={adding}>
                {adding ? 'Close' : '+ Add a chore'}
              </button>
            }
          >
            {adding && (
              <AddChore
                busy={busy}
                onAdd={(input) =>
                  act(() => chores.addChore(input, me.id), `Added ${input.name.trim()}`).then((r) => {
                    if (r !== undefined) setAdding(false);
                    return r !== undefined;
                  })
                }
              />
            )}
            {visibleChores.length === 0 ? (
              <Empty>No chores yet. Add one below.</Empty>
            ) : (
              <ul className="divide-y divide-line">
                {visibleChores.map((c) => (
                  <li key={c.id}>
                    <SwipeRow enabled={canDelete && familyFeatures} actionLabel="Delete" onAction={() => void deleteChore(c)}>
                      <ChoreRow
                        chore={c}
                        busy={busy}
                        isParent={isParent}
                        onLog={(memberId, doneOn, note) => logIt(c, memberId, doneOn, note)}
                        onSave={(input) => act(() => chores.updateChore(c.id, input, me.id), 'Chore saved').then((r) => r !== undefined)}
                        onDelete={canDelete ? () => void deleteChore(c) : undefined}
                      />
                    </SwipeRow>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-xs text-muted">
              {familyFeatures && 'Star the chores you like to keep them at the top of your own list. '}
              Anyone can add a chore. Only parents can change a name or price, delete a chore, or mark a balance paid. Deleted chores
              stay in the history and can be restored.
            </p>
            {isParent && (
              <div className="mt-3 border-t border-line pt-3">
                <button className="btn-ghost px-2 text-sm" onClick={() => setShowDeleted((v) => !v)} aria-expanded={showDeleted}>
                  {showDeleted ? 'Hide deleted chores' : `Deleted chores (${deletedChores.length})`}
                </button>
                {showDeleted &&
                  (deletedChores.length === 0 ? (
                    <p className="px-2 py-2 text-sm text-muted">Nothing deleted.</p>
                  ) : (
                    <ul className="mt-1 divide-y divide-line" aria-label="Deleted chores">
                      {deletedChores.map((c) => (
                        <li key={c.id} className="flex items-center gap-3 py-2">
                          <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.name}</span>
                          <span className="text-sm text-muted">{fmtCents(c.priceCents)}</span>
                          <button
                            className="btn-secondary px-3 py-1"
                            disabled={busy}
                            onClick={() => act(() => chores.setChoreArchived(c.id, false, me.id), `${c.name} restored`)}
                          >
                            Restore
                          </button>
                        </li>
                      ))}
                    </ul>
                  ))}
              </div>
            )}
          </Section>

          <History data={data} choreById={choreById} busy={busy} onDelete={(id) => act(() => chores.deleteChoreLog(id, me.id), 'Entry deleted')} />
        </>
      )}

      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6" aria-live="polite">
        {undo && (
          <div className="pointer-events-auto flex max-w-md items-center gap-3 rounded-xl bg-ink px-4 py-2.5 text-sm font-medium text-white shadow-lg">
            <span>{undo.text}</span>
            <button className="font-bold text-amber-300 underline-offset-2 hover:underline" onClick={undoLast}>
              Undo
            </button>
          </div>
        )}
        {msg && (
          <button
            onClick={() => setMsg(null)}
            className={`pointer-events-auto max-w-md rounded-xl px-4 py-2.5 text-sm font-medium shadow-lg ${msg.kind === 'error' ? 'bg-rose-700 text-white' : 'bg-ink text-white'}`}
          >
            {msg.text}
          </button>
        )}
      </div>
    </div>
  );
}

function fmtWeek(): string {
  const { start, end } = weekRange();
  const f = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${f(start)} – ${f(end)}`;
}

const NO_TOTALS: Omit<ChoreTotals, 'memberId'> = { thisWeekCents: 0, unpaidCents: 0, unpaidCount: 0, logCount: 0, paidCents: 0 };

function EarningsCard({
  member,
  totals,
  isParent,
  busy,
  onPay,
}: {
  member: Member;
  totals: ChoreTotals | undefined;
  isParent: boolean;
  busy: boolean;
  onPay: (expectedCents: number, note: string) => Promise<unknown>;
}) {
  const e = totals ?? NO_TOTALS;
  const [confirm, setConfirm] = useState(false);
  const [note, setNote] = useState('');
  return (
    <li className="rounded-xl border border-line bg-white p-3">
      <div className="flex items-center gap-2">
        <Avatar member={member} size={26} />
        <span className="font-semibold">{member.name}</span>
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-2 text-center">
        <div className="rounded-lg bg-cream px-2 py-1.5">
          <dt className="text-[10px] font-semibold uppercase tracking-wide text-muted">This week</dt>
          <dd className="font-display text-lg font-bold">{fmtCents(e.thisWeekCents)}</dd>
        </div>
        <div className={`rounded-lg px-2 py-1.5 ${e.unpaidCents > 0 ? 'bg-emerald-50' : 'bg-cream'}`}>
          <dt className="text-[10px] font-semibold uppercase tracking-wide text-muted">Unpaid</dt>
          <dd className={`font-display text-lg font-bold ${e.unpaidCents > 0 ? 'text-emerald-800' : ''}`}>{fmtCents(e.unpaidCents)}</dd>
        </div>
      </dl>
      <p className="mt-1.5 text-xs text-muted">
        {e.logCount} done all time · {fmtCents(e.paidCents)} paid out
      </p>
      {isParent &&
        e.unpaidCents > 0 &&
        (confirm ? (
          <div className="mt-2 space-y-2">
            <input className="input" placeholder="Note (optional), e.g. cash" value={note} onChange={(ev) => setNote(ev.target.value)} aria-label={`Payout note for ${member.name}`} />
            <div className="flex gap-2">
              <button
                className="btn-primary flex-1"
                disabled={busy}
                onClick={async () => {
                  await onPay(e.unpaidCents, note);
                  setConfirm(false);
                  setNote('');
                }}
              >
                Pay {fmtCents(e.unpaidCents)}
              </button>
              <button className="btn-ghost" onClick={() => setConfirm(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button className="btn-secondary mt-2 w-full" onClick={() => setConfirm(true)}>
            Mark paid
          </button>
        ))}
    </li>
  );
}

function ChoreRow({
  chore,
  busy,
  isParent,
  onLog,
  onSave,
  onDelete,
}: {
  chore: Chore;
  busy: boolean;
  isParent: boolean;
  onLog: (memberId: string, doneOn: string, note: string) => Promise<boolean>;
  onSave: (input: { name: string; priceCents: number; note: string }) => Promise<boolean>;
  /** Parents only (archives the chore). */
  onDelete?: () => void;
}) {
  const { me, state } = useApp();
  const [more, setMore] = useState(false);
  const [editing, setEditing] = useState(false);
  const [memberId, setMemberId] = useState(me.id);
  const [doneOn, setDoneOn] = useState(todayIso());
  const [note, setNote] = useState('');

  if (editing) {
    return (
      <div className="bg-paper py-3">
        <ChoreForm
          initial={{ name: chore.name, price: (chore.priceCents / 100).toString(), note: chore.note }}
          submitLabel="Save"
          busy={busy}
          onCancel={() => setEditing(false)}
          onSubmit={async (input) => {
            if (await onSave(input)) setEditing(false);
          }}
        />
      </div>
    );
  }

  return (
    <div className="bg-paper py-3">
      <div className="flex items-center gap-3">
        <span className="-mr-2 -ml-2 inline-flex">
          <StarButton id={choreKey(chore.id)} name={chore.name} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <span className="font-semibold">{chore.name}</span>
            {chore.archived && <span className="chip bg-stone-100 text-[10px] text-muted">Archived</span>}
          </div>
          {chore.note && <p className="text-xs text-muted">{chore.note}</p>}
        </div>
        <span className="shrink-0 font-display text-lg font-bold text-emerald-800">{fmtCents(chore.priceCents)}</span>
        {!chore.archived && (
          <button className="btn-primary shrink-0 px-3" disabled={busy} onClick={() => onLog(me.id, todayIso(), '')} aria-label={`I did this: ${chore.name}`}>
            I did this
          </button>
        )}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 text-xs">
        {!chore.archived && (
          <button className="font-semibold text-muted hover:text-ink" onClick={() => setMore((m) => !m)} aria-expanded={more}>
            {more ? 'Less' : 'Someone else, a note or another day'}
          </button>
        )}
        {isParent && (
          <>
            <button className="font-semibold text-muted hover:text-ink" onClick={() => setEditing(true)} aria-label={`Edit ${chore.name}`}>
              Edit
            </button>
            {onDelete && (
              <button
                className="font-semibold text-muted hover:text-rose-700 focus-visible:text-rose-700"
                onClick={onDelete}
                aria-label={`Delete ${chore.name}`}
              >
                Delete
              </button>
            )}
          </>
        )}
      </div>
      {more && !chore.archived && (
        <form
          className="mt-2 grid gap-2 rounded-xl bg-cream p-3 sm:grid-cols-[1fr_10rem_1fr_auto] sm:items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await onLog(memberId, doneOn, note)) {
              setMore(false);
              setNote('');
              setMemberId(me.id);
              setDoneOn(todayIso());
            }
          }}
        >
          <label className="text-xs font-semibold text-muted">
            Who did it
            <select className="input mt-1" value={memberId} onChange={(e) => setMemberId(e.target.value)}>
              {state.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id === me.id ? `${m.name} (me)` : m.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-muted">
            When
            <input className="input mt-1" type="date" value={doneOn} onChange={(e) => setDoneOn(e.target.value)} required />
          </label>
          <label className="text-xs font-semibold text-muted">
            Note
            <input className="input mt-1" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
          </label>
          <button className="btn-primary" disabled={busy}>
            Log it
          </button>
        </form>
      )}
    </div>
  );
}

function ChoreForm({
  initial,
  submitLabel,
  busy,
  onSubmit,
  onCancel,
}: {
  initial: { name: string; price: string; note: string };
  submitLabel: string;
  busy: boolean;
  onSubmit: (input: { name: string; priceCents: number; note: string }) => Promise<void>;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [price, setPrice] = useState(initial.price);
  const [note, setNote] = useState(initial.note);
  const cents = parseDollars(price);
  const input = { name, priceCents: cents ?? -1, note };
  const err = cents === null ? 'Enter a price like 10 or 7.50.' : validateChore(input);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (err) return;
    await onSubmit(input);
  }

  return (
    <form onSubmit={submit} className="grid gap-2 sm:grid-cols-[1fr_7rem_1fr_auto] sm:items-end">
      <label className="text-xs font-semibold text-muted">
        Chore
        <input className="input mt-1" value={name} maxLength={MAX_CHORE_NAME} onChange={(e) => setName(e.target.value)} placeholder="e.g. Wash the car" />
      </label>
      <label className="text-xs font-semibold text-muted">
        Price ($)
        <input className="input mt-1" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="10" />
      </label>
      <label className="text-xs font-semibold text-muted">
        Note
        <input className="input mt-1" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Optional, e.g. 12+" />
      </label>
      <div className="flex gap-2">
        <button className="btn-primary flex-1" disabled={busy || !!err || !name.trim()}>
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

function AddChore({ busy, onAdd }: { busy: boolean; onAdd: (input: { name: string; priceCents: number; note: string }) => Promise<boolean> }) {
  const [key, setKey] = useState(0);
  return (
    <div className="mb-3 rounded-xl border border-dashed border-line bg-cream/60 p-3">
      <p className="mb-2 text-xs text-muted">Anyone can add a chore. Only parents can change a name or price, or archive a chore.</p>
      <ChoreForm
        key={key}
        initial={{ name: '', price: '', note: '' }}
        submitLabel="Add"
        busy={busy}
        onSubmit={async (input) => {
          if (await onAdd(input)) setKey((k) => k + 1);
        }}
      />
    </div>
  );
}

function History({ data, choreById, busy, onDelete }: { data: ChoresState; choreById: Record<string, Chore>; busy: boolean; onDelete: (id: string) => Promise<unknown> }) {
  const { state, me, memberById } = useApp();
  const [who, setWho] = useState('');
  const isParent = me.role === 'parent';
  // Order by when things were recorded (logs: createdAt, payouts: paidAt); the label shows doneOn.
  type Row = { kind: 'log' | 'payout'; at: number; id: string };
  const rows: Row[] = [
    ...data.logs.filter((l) => !who || l.memberId === who).map((l) => ({ kind: 'log' as const, at: Date.parse(l.createdAt), id: l.id })),
    ...data.payouts.filter((p) => !who || p.memberId === who).map((p) => ({ kind: 'payout' as const, at: Date.parse(p.paidAt), id: p.id })),
  ].sort((a, b) => b.at - a.at);
  const logById = Object.fromEntries(data.logs.map((l) => [l.id, l]));
  const payoutById = Object.fromEntries(data.payouts.map((p) => [p.id, p]));
  const name = (id: string | null) => (id ? (memberById[id]?.name ?? 'Someone') : 'Someone');
  const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  return (
    <Section
      title="History"
      action={
        <select className="input w-auto py-1" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Filter history by person">
          <option value="">Everyone</option>
          {state.members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      }
    >
      {rows.length === 0 ? (
        <Empty>Nothing logged yet.</Empty>
      ) : (
        <ul className="divide-y divide-line">
          {rows.slice(0, 100).map((r) => {
            if (r.kind === 'payout') {
              const p = payoutById[r.id];
              return (
                <li key={`p-${p.id}`} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="chip bg-emerald-100 text-emerald-900">Paid</span>
                  <span className="min-w-0 flex-1">
                    <strong>{name(p.memberId)}</strong> was paid {fmtCents(p.amountCents)} by {name(p.paidBy)}
                    {p.note && <span className="text-muted"> · {p.note}</span>}
                  </span>
                  <span className="shrink-0 text-xs text-muted">{day(p.paidAt)}</span>
                </li>
              );
            }
            const l = logById[r.id];
            const canDelete = !l.payoutId && (isParent || l.loggedBy === me.id);
            return (
              <li key={`l-${l.id}`} className="flex items-center gap-3 py-2.5 text-sm">
                {l.memberId && memberById[l.memberId] ? (
                  <Avatar member={memberById[l.memberId]} size={22} />
                ) : (
                  <span className="h-[22px] w-[22px] shrink-0 rounded-full border-2 border-dashed border-stone-300" />
                )}
                <span className="min-w-0 flex-1">
                  <strong>{name(l.memberId)}</strong> {choreById[l.choreId]?.name ?? 'a chore'}{' '}
                  <span className="font-semibold text-emerald-800">{fmtCents(l.priceCents)}</span>
                  {l.payoutId ? <span className="text-xs text-muted"> · paid</span> : <span className="text-xs text-amber-700"> · unpaid</span>}
                  {l.note && <span className="block text-xs text-muted">{l.note}</span>}
                  {l.loggedBy && l.loggedBy !== l.memberId && <span className="block text-xs text-muted">logged by {name(l.loggedBy)}</span>}
                </span>
                <span className="shrink-0 text-xs text-muted">{day(l.doneOn)}</span>
                {canDelete && (
                  <button className="btn-ghost shrink-0 px-2 py-1 text-xs text-rose-700" disabled={busy} onClick={() => onDelete(l.id)} aria-label={`Delete entry: ${choreById[l.choreId]?.name ?? 'chore'} on ${day(l.doneOn)}`}>
                    Delete
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
