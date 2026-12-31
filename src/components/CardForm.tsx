import { useState, type FormEvent } from 'react';
import type { Frequency, SuitId } from '../data/types';
import { FREQUENCY_LABEL } from '../domain/format';
import { SUITS } from '../domain/suits';
import { FREQUENCIES, MAX_CARD_HOURS, MAX_CARD_NAME, MAX_CARD_SUMMARY, MAX_PAY_CENTS, validateCardDetails, validateCardPay } from '../domain/validation';
import type { CardDetails } from '../repo/types';

type Full = Required<CardDetails>;

const TAGS: { key: 'dailyGrind' | 'happyHand' | 'expected'; label: string; hint: string }[] = [
  { key: 'dailyGrind', label: 'Daily grind', hint: 'Comes up every day on a fixed schedule.' },
  { key: 'happyHand', label: 'Happy Hand', hint: 'Part of the small starter set to deal first.' },
  { key: 'expected', label: 'Expected of everyone', hint: 'Everyone does their own: no owner, no pay, not counted as workload.' },
];

const num = (s: string) => (s.trim() === '' ? NaN : Number(s));

/** Add or edit a card's name, tags and other details. */
export function CardForm({
  initial,
  original,
  owned = false,
  payCents,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: Full;
  /** The built-in card's own details; shows "Use original" when given. */
  original?: Full;
  /** Someone owns the card now (marking it expected releases it). */
  owned?: boolean;
  /** Current weekly allowance in cents; leave out to hide the field (only parents can set it). */
  payCents?: number;
  submitLabel: string;
  /** `payCents` is null when the allowance wasn't changed. */
  onSubmit: (d: Full, payCents: number | null) => Promise<unknown>;
  onCancel: () => void;
}) {
  const [d, setD] = useState(initial);
  // Numbers stay text while typing so they can be cleared.
  const [hours, setHours] = useState(String(initial.hoursPerWeek));
  const [ownerAge, setOwnerAge] = useState(String(initial.minOwnerAge));
  const [helperAge, setHelperAge] = useState(String(initial.minHelperAge ?? ''));
  const initialPay = payCents ? String(payCents / 100) : '';
  const [pay, setPay] = useState(initialPay);
  const canBePaid = payCents !== undefined && !d.expected && d.suit !== 'unicorn';
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Full>) => setD((cur) => ({ ...cur, ...patch }));

  function fillOriginal(o: Full) {
    setD(o);
    setHours(String(o.hoursPerWeek));
    setOwnerAge(String(o.minOwnerAge));
    setHelperAge(String(o.minHelperAge ?? ''));
    setError(null);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: Full = {
      ...d,
      name: d.name.trim(),
      summary: d.summary.trim(),
      hoursPerWeek: num(hours),
      minOwnerAge: num(ownerAge),
      minHelperAge: helperAge.trim() === '' ? null : num(helperAge),
    };
    // Blank means unpaid.
    const cents = canBePaid && pay !== initialPay ? Math.round(Number(pay) * 100) : null;
    const err = validateCardDetails(next, true) ?? validateCardPay(cents);
    setError(err);
    if (err) return;
    setBusy(true);
    await onSubmit(next, cents);
    setBusy(false);
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <label className="block">
        <span className="label">Card name</span>
        <input className="input" value={d.name} maxLength={MAX_CARD_NAME} onChange={(e) => set({ name: e.target.value })} />
      </label>
      <label className="block">
        <span className="label">What it covers</span>
        <textarea className="input min-h-16" value={d.summary} maxLength={MAX_CARD_SUMMARY} onChange={(e) => set({ summary: e.target.value })} />
      </label>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="label">Suit</span>
          <select className="input" value={d.suit} onChange={(e) => set({ suit: e.target.value as SuitId })}>
            {SUITS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">How often</span>
          <select className="input" value={d.frequency} onChange={(e) => set({ frequency: e.target.value as Frequency })}>
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {FREQUENCY_LABEL[f]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Hours per week</span>
          <input className="input" type="number" inputMode="decimal" min={0} max={MAX_CARD_HOURS} step="any" value={hours} onChange={(e) => setHours(e.target.value)} />
        </label>
      </div>
      {d.suit === 'wild' && <p className="text-xs text-muted">Wild cards stay out of play until someone activates them.</p>}

      <fieldset>
        <legend className="label">Tags</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {TAGS.map((t) => (
            <label key={t.key} className="flex cursor-pointer items-start gap-2 rounded-xl border border-line bg-white p-3 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={d[t.key]} onChange={(e) => set({ [t.key]: e.target.checked })} />
              <span>
                <span className="block font-semibold">{t.label}</span>
                <span className="block text-xs text-muted">{t.hint}</span>
              </span>
            </label>
          ))}
        </div>
        {owned && d.expected && <p className="mt-2 text-sm text-amber-800">Saving this as expected takes the card away from its current owner.</p>}
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">Can own from age</span>
          <input className="input" type="number" inputMode="numeric" min={0} max={99} value={ownerAge} onChange={(e) => setOwnerAge(e.target.value)} />
          <span className="mt-1 block text-xs text-muted">18 or more means adults only.</span>
        </label>
        <label className="block">
          <span className="label">Can help from age</span>
          <input className="input" type="number" inputMode="numeric" min={0} max={99} value={helperAge} onChange={(e) => setHelperAge(e.target.value)} />
          <span className="mt-1 block text-xs text-muted">Leave blank if younger kids can&apos;t help.</span>
        </label>
      </div>

      {canBePaid && (
        <label className="block">
          <span className="label">Weekly allowance ($)</span>
          <input className="input sm:max-w-48" type="number" inputMode="decimal" min={0} max={MAX_PAY_CENTS / 100} step="any" value={pay} onChange={(e) => setPay(e.target.value)} />
          <span className="mt-1 block text-xs text-muted">For a kid who owns the whole card. Leave blank for unpaid.</span>
        </label>
      )}

      {error && (
        <p role="alert" className="text-sm font-semibold text-rose-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-primary" disabled={busy || d.name.trim() === ''}>
          {submitLabel}
        </button>
        <button type="button" className="btn-ghost" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
        {original && (
          <button type="button" className="btn-ghost" disabled={busy} onClick={() => fillOriginal(original)}>
            Use original details
          </button>
        )}
      </div>
    </form>
  );
}
