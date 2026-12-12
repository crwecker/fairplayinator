import { useState } from 'react';
import { Link } from 'react-router';
import { useApp } from '../app/session';
import { cards, cardsInSuit } from '../data/cards';
import { baselinePlaceholders } from '../data/baseline-placeholders';
import { mapPlaceholders } from '../domain/baselineMapping';
import { fmtHours } from '../domain/format';
import { SUITS } from '../domain/suits';
import { isInPlay } from '../domain/accounting';
import { BaselineEditor, BaselineSplitView } from '../components/BaselineEditor';
import { PlaceholderBadge } from '../components/bits';
import type { Card } from '../data/types';

export function BaselinePage() {
  const { state, me, run } = useApp();
  const placeholders = Object.values(state.baselines).filter((b) => b.isPlaceholder).length;
  const recorded = Object.keys(state.baselines).length;
  const missing = cards.filter((c) => !state.baselines[c.id] && baselinePlaceholders[c.id]);
  const unslotted = state.members.filter((m) => !m.slot).length;

  async function seed() {
    const mapping = mapPlaceholders(
      Object.fromEntries(missing.map((c) => [c.id, baselinePlaceholders[c.id]])),
      state.members,
    );
    await run(async (repo) => {
      const n = await repo.seedBaselines(mapping, me.id);
      if (n === 0) throw new Error('No placeholders matched anyone. Give family members slots on the Family page first.');
    }, 'Placeholder baselines loaded');
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="h-page">Baseline</h1>
        <p className="mt-1 max-w-2xl text-muted">
          Who does each card <em>today</em>, before any re-dealing. Be honest; this is the starting line, not a verdict.
        </p>
      </div>

      {placeholders > 0 && (
        <div className="rounded-2xl border border-dashed border-amber-400 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">
            {placeholders} of {recorded} recorded cards are still placeholder guesses.
          </p>
          <p className="mt-1">
            They were filled in as a rough starting point. Open each one, fix the split, and save (or press <strong>Confirm guess</strong> if
            it&apos;s right). Placeholders still count in the Balance page until you replace them.
          </p>
        </div>
      )}

      {missing.length > 0 && (
        <div className="card-surface flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold">{missing.length} cards have no baseline yet.</p>
            <p className="text-muted">
              Load the built-in guesses, mapped to each person&apos;s household slot.
              {unslotted > 0 && (
                <>
                  {' '}
                  {unslotted} {unslotted === 1 ? 'person has' : 'people have'} no slot; set slots on the{' '}
                  <Link to="/family" className="font-semibold text-brand">
                    Family page
                  </Link>{' '}
                  first.
                </>
              )}
            </p>
          </div>
          <button className="btn-primary" onClick={seed}>
            Load placeholder baselines
          </button>
        </div>
      )}

      <div className="space-y-3">
        {SUITS.map((s) => {
          const list = cardsInSuit(s.id).filter((c) => !c.expected);
          if (list.length === 0) return null;
          const confirmed = list.filter((c) => state.baselines[c.id] && !state.baselines[c.id].isPlaceholder).length;
          return (
            <details key={s.id} className="card-surface group overflow-hidden" open={s.id === 'home'}>
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
                <span className="h-8 w-1.5 rounded-full" style={{ background: s.color }} />
                <span className="font-display text-lg font-bold">{s.label}</span>
                <span className="text-sm text-muted">
                  {confirmed}/{list.length} confirmed
                </span>
                <span className="ml-auto text-muted transition group-open:rotate-90">&rsaquo;</span>
              </summary>
              <ul className="divide-y divide-line border-t border-line">
                {list.map((c) => (
                  <BaselineRow key={c.id} card={c} />
                ))}
              </ul>
            </details>
          );
        })}
      </div>
    </div>
  );
}

function BaselineRow({ card }: { card: Card }) {
  const { state } = useApp();
  const [open, setOpen] = useState(false);
  const b = state.baselines[card.id];
  const inPlay = isInPlay(card, state.cardStates[card.id]);
  return (
    <li className="px-4 py-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <div className="flex min-w-0 items-center gap-2 sm:w-64 sm:shrink-0">
          <Link to={`/cards/${card.id}`} className="truncate font-semibold hover:text-brand">
            {card.name}
          </Link>
          <span className="shrink-0 text-xs text-muted">{fmtHours(card.hoursPerWeek)}</span>
          {!inPlay && <span className="chip shrink-0 bg-stone-100 text-[10px] text-muted">not in play</span>}
        </div>
        <div className="min-w-0 flex-1">
          <BaselineSplitView baseline={b} />
        </div>
        <div className="flex items-center gap-2 sm:justify-end">
          {b?.isPlaceholder && <PlaceholderBadge />}
          <button className="btn-secondary ml-auto px-3 py-1 text-xs sm:ml-0" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? 'Close' : 'Edit'}
          </button>
        </div>
      </div>
      {open && (
        <div className="mt-3 rounded-xl bg-cream p-3">
          <BaselineEditor card={card} baseline={b} onDone={() => setOpen(false)} />
        </div>
      )}
    </li>
  );
}
