import { useState, type FormEvent } from 'react';
import { useApp } from '../app/session';
import { fmtDate, todayIso } from '../domain/format';
import { Avatar, Empty, Section } from '../components/bits';

export function CheckInsPage() {
  const { state, memberById } = useApp();
  const [open, setOpen] = useState(state.checkIns.length === 0);
  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="h-page">Check-ins</h1>
          <p className="mt-1 max-w-2xl text-muted">A short weekly meeting keeps the deal fair. Log what came up so next week starts from it.</p>
        </div>
        {!open && (
          <button className="btn-primary shrink-0" onClick={() => setOpen(true)}>
            New check-in
          </button>
        )}
      </div>

      {open && <NewCheckIn onDone={() => setOpen(false)} />}

      {state.checkIns.length === 0 ? (
        <Empty>No check-ins logged yet.</Empty>
      ) : (
        <ol className="space-y-3">
          {state.checkIns.map((c) => (
            <li key={c.id} className="card-surface p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold">{fmtDate(c.heldOn)}</h2>
                <div className="ml-auto flex -space-x-1.5">
                  {c.attendees.map((id) =>
                    memberById[id] ? (
                      <span key={id} className="rounded-full ring-2 ring-paper" title={memberById[id].name}>
                        <Avatar member={memberById[id]} size={24} />
                      </span>
                    ) : null,
                  )}
                </div>
              </div>
              <dl className="mt-2 grid gap-3 text-sm sm:grid-cols-2">
                <Field label="Wins" text={c.wins} tone="text-emerald-700" />
                <Field label="Struggles" text={c.struggles} tone="text-rose-700" />
                <Field label="Cards to re-deal" text={c.redeals} tone="text-brand-dark" />
                <Field label="Notes" text={c.notes} tone="text-muted" />
              </dl>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Field({ label, text, tone }: { label: string; text: string; tone: string }) {
  if (!text) return null;
  return (
    <div>
      <dt className={`text-xs font-semibold uppercase tracking-wide ${tone}`}>{label}</dt>
      <dd className="whitespace-pre-wrap">{text}</dd>
    </div>
  );
}

function NewCheckIn({ onDone }: { onDone: () => void }) {
  const { state, me, run } = useApp();
  const [heldOn, setHeldOn] = useState(todayIso());
  const [attendees, setAttendees] = useState<string[]>(state.members.map((m) => m.id));
  const [wins, setWins] = useState('');
  const [struggles, setStruggles] = useState('');
  const [redeals, setRedeals] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const ok = await run((r) => r.addCheckIn({ heldOn, attendees, wins, struggles, redeals, notes }, me.id), 'Check-in saved');
    setBusy(false);
    if (ok) onDone();
  }

  return (
    <Section title="New check-in">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
          <div>
            <label className="label" htmlFor="ci-date">
              Date
            </label>
            <input id="ci-date" type="date" className="input" value={heldOn} onChange={(e) => setHeldOn(e.target.value)} required />
          </div>
          <fieldset>
            <legend className="label">Who was there</legend>
            <div className="flex flex-wrap gap-1.5">
              {state.members.map((m) => {
                const on = attendees.includes(m.id);
                return (
                  <button
                    type="button"
                    key={m.id}
                    aria-pressed={on}
                    onClick={() => setAttendees(on ? attendees.filter((a) => a !== m.id) : [...attendees, m.id])}
                    className={`inline-flex items-center gap-1.5 rounded-full border py-1 pr-3 pl-1 text-sm font-semibold ${on ? 'border-brand bg-brand-soft' : 'border-line bg-white text-muted'}`}
                  >
                    <Avatar member={m} size={22} />
                    {m.name}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Area id="ci-wins" label="Wins" hint="What went well? Who stepped up?" value={wins} set={setWins} />
          <Area id="ci-struggles" label="Struggles" hint="What slipped? Where did an MSC get missed?" value={struggles} set={setStruggles} />
          <Area id="ci-redeals" label="Cards to re-deal" hint="Anything changing hands this week?" value={redeals} set={setRedeals} />
          <Area id="ci-notes" label="Notes" hint="Upcoming busy weeks, wild cards, ideas." value={notes} set={setNotes} />
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onDone}>
            Cancel
          </button>
          <button className="btn-primary" disabled={busy}>
            Save check-in
          </button>
        </div>
      </form>
    </Section>
  );
}

function Area({ id, label, hint, value, set }: { id: string; label: string; hint: string; value: string; set: (v: string) => void }) {
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <textarea id={id} className="input min-h-20" placeholder={hint} value={value} onChange={(e) => set(e.target.value)} />
    </div>
  );
}
