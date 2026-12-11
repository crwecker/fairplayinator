import { useState } from 'react';
import { useApp } from '../app/session';
import type { Card } from '../data/types';
import type { BaselineCard, BaselineShare } from '../repo/types';
import { Avatar, PlaceholderBadge, SplitBar } from './bits';

function sharesTotal(b: BaselineCard | undefined): number {
  return (b?.shares ?? []).reduce((a, s) => a + s.percent, 0);
}

/** Who does this card today: a read-only split, or a compact percent-per-person editor. */
export function BaselineSplitView({ baseline }: { baseline: BaselineCard | undefined }) {
  const { memberById } = useApp();
  if (!baseline) return <p className="text-sm text-muted">Not recorded yet.</p>;
  const total = sharesTotal(baseline);
  if (baseline.shares.length === 0) {
    // An empty confirmed baseline is a deliberate "nobody"; an empty placeholder is leftover.
    return baseline.isPlaceholder ? (
      <p className="text-sm font-semibold text-rose-700">Needs redoing.</p>
    ) : (
      <p className="text-sm text-muted">Nobody does this today.</p>
    );
  }
  const sorted = [...baseline.shares].sort((a, b) => b.percent - a.percent);
  return (
    <div className="space-y-2">
      {total !== 100 && (
        <p className="text-xs font-semibold text-rose-700">Only {total}% recorded (someone was removed). Needs redoing.</p>
      )}
      <SplitBar
        parts={sorted.map((s) => ({ percent: s.percent, color: memberById[s.memberId]?.color ?? '#aaa', label: memberById[s.memberId]?.name ?? '?' }))}
      />
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
        {sorted.map((s) => (
          <span key={s.memberId} className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: memberById[s.memberId]?.color ?? '#aaa' }} />
            {memberById[s.memberId]?.name ?? 'Someone'} <span className="text-muted">{s.percent}%</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function BaselineEditor({ card, baseline, onDone }: { card: Card; baseline: BaselineCard | undefined; onDone?: () => void }) {
  const { state, me, run } = useApp();
  const initial = Object.fromEntries((baseline?.shares ?? []).map((s) => [s.memberId, s.percent]));
  const [values, setValues] = useState<Record<string, number>>(initial);
  const [busy, setBusy] = useState(false);
  const total = Object.values(values).reduce((a, b) => a + (b || 0), 0);
  const valid = total === 100 || total === 0;

  function setFor(id: string, v: number) {
    setValues((prev) => ({ ...prev, [id]: Math.max(0, Math.min(100, Math.round(v || 0))) }));
  }

  async function save(shares: BaselineShare[]) {
    setBusy(true);
    const ok = await run((repo) => repo.saveBaseline(card.id, shares, false, me.id), `Baseline saved for ${card.name}`);
    setBusy(false);
    if (ok) onDone?.();
  }

  const shares: BaselineShare[] = Object.entries(values)
    .filter(([, p]) => p > 0)
    .map(([memberId, percent]) => ({ memberId, percent }));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-1.5 min-[420px]:grid-cols-2">
        {state.members.map((m) => (
          <div key={m.id} className="flex items-center gap-2 rounded-xl border border-line bg-white px-2.5 py-1.5">
            <Avatar member={m} size={22} />
            <label htmlFor={`pct-${card.id}-${m.id}`} className="min-w-0 flex-1 truncate text-sm font-medium">
              {m.name}
            </label>
            <button type="button" className="btn-ghost h-7 w-7 p-0" aria-label={`Less for ${m.name}`} onClick={() => setFor(m.id, (values[m.id] ?? 0) - 5)}>
              −
            </button>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              className="w-14 rounded-lg border border-line px-1.5 py-1 text-right text-base tabular-nums sm:text-sm"
              value={values[m.id] ?? 0}
              onChange={(e) => setFor(m.id, Number(e.target.value))}
              id={`pct-${card.id}-${m.id}`}
            />
            <button type="button" className="btn-ghost h-7 w-7 p-0" aria-label={`More for ${m.name}`} onClick={() => setFor(m.id, (values[m.id] ?? 0) + 5)}>
              +
            </button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`text-sm font-semibold tabular-nums ${valid ? 'text-emerald-700' : 'text-rose-700'}`}>
          Total {total}%{total === 0 ? ' (nobody)' : valid ? '' : ' (must be 100)'}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          {baseline?.isPlaceholder && sharesTotal(baseline) === 100 && (
            <button className="btn-secondary" disabled={busy} onClick={() => save(baseline.shares)} title="Keep the guess as the real baseline">
              Confirm guess
            </button>
          )}
          {onDone && (
            <button className="btn-ghost" onClick={onDone}>
              Cancel
            </button>
          )}
          <button className="btn-primary" disabled={busy || !valid} onClick={() => save(shares)}>
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

export function BaselineBlock({ card, baseline }: { card: Card; baseline: BaselineCard | undefined }) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        {baseline?.isPlaceholder && <PlaceholderBadge />}
        <button className="btn-ghost ml-auto px-2 py-1 text-xs" onClick={() => setEditing((e) => !e)}>
          {editing ? 'Close editor' : 'Edit split'}
        </button>
      </div>
      {editing ? <BaselineEditor card={card} baseline={baseline} onDone={() => setEditing(false)} /> : <BaselineSplitView baseline={baseline} />}
    </div>
  );
}
