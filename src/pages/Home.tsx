import { useState } from 'react';
import { Link } from 'react-router';
import { useApp } from '../app/session';
import { cards } from '../data/cards';
import { handOf, isKid, potentialAllowance, sumHours } from '../domain/accounting';
import { canOwn } from '../domain/age';
import { fmtDate, fmtHours, fmtMoney } from '../domain/format';
import { CardTile } from '../components/CardTile';
import { Empty, Section } from '../components/bits';
import { Icon } from '../components/Icon';
import type { AppState } from '../repo/types';

import { CHECKLIST_KEY, READ_RULES_KEY } from '../app/keys';

interface Step {
  id: string;
  title: string;
  detail: string;
  link: string;
  linkText: string;
  auto: boolean;
  progress?: string;
}

function steps(state: AppState): Step[] {
  const happy = cards.filter((c) => c.happyHand);
  const happyDone = happy.filter((c) => {
    const cs = state.cardStates[c.id];
    return cs?.ownerId && cs.agreedMsc.trim();
  }).length;
  const firstCheckIn = state.checkIns.at(-1);
  const redealt =
    !!firstCheckIn &&
    state.events.some((e) => (e.kind === 'dealt' || e.kind === 'released' || e.kind === 'taken') && e.at > firstCheckIn.createdAt);
  return [
    {
      id: 'rules',
      title: 'Read the rules together',
      detail: 'Ten minutes with the Playbook so everyone means the same thing by "own a card".',
      link: '/playbook',
      linkText: 'Open the Playbook',
      auto: localStorage.getItem(READ_RULES_KEY) === '1',
    },
    {
      id: 'not-in-play',
      title: 'Take out cards that are not in play',
      detail: 'Some cards just do not apply to us. Mark them out of play so they stop counting.',
      link: '/cards',
      linkText: 'Browse cards',
      auto: Object.values(state.cardStates).some((cs) => cs.inPlay === false),
    },
    {
      id: 'baseline',
      title: 'Record the baseline',
      detail: 'Write down who does each card today, honestly. The placeholders are only guesses.',
      link: '/baseline',
      linkText: 'Go to Baseline',
      auto: Object.values(state.baselines).some((b) => !b.isPlaceholder),
    },
    {
      id: 'happy-hand',
      title: 'Deal a starter Happy Hand and agree each MSC',
      detail: 'Start small: deal the starter cards and agree what "done" looks like for each one.',
      link: '/cards?happy=1',
      linkText: 'See Happy Hand cards',
      auto: happy.length > 0 && happyDone === happy.length,
      progress: `${happyDone} of ${happy.length} dealt with an agreed standard`,
    },
    {
      id: 'check-in',
      title: 'Hold a weekly check-in',
      detail: 'A short, regular family meeting: wins, struggles, and anything to re-deal.',
      link: '/check-ins',
      linkText: 'Log a check-in',
      auto: state.checkIns.length > 0,
    },
    {
      id: 'redeal',
      title: 'Re-deal as life changes',
      detail: 'New school year, new job, a teen who can drive: move cards when life moves.',
      link: '/accounting',
      linkText: 'Check the balance',
      auto: redealt,
    },
  ];
}

function useManualChecks(): [Record<string, boolean>, (id: string, v: boolean) => void] {
  const [checks, setChecks] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem(CHECKLIST_KEY) ?? '{}') as Record<string, boolean>;
    } catch {
      return {};
    }
  });
  return [
    checks,
    (id, v) => {
      const next = { ...checks, [id]: v };
      localStorage.setItem(CHECKLIST_KEY, JSON.stringify(next));
      setChecks(next);
    },
  ];
}

export function HomePage() {
  const { state, me, memberById } = useApp();
  const hand = handOf(cards, state, me.id);
  const hours = sumHours(hand, state);
  const kid = isKid(me);
  const allowance = kid ? (potentialAllowance(cards, state).byKid[me.id]?.total ?? 0) : 0;
  const nextHappy = cards.filter((c) => c.happyHand && !state.cardStates[c.id]?.ownerId);
  const mine = nextHappy.filter((c) => canOwn(c, me));
  const [manual, setManual] = useManualChecks();
  const list = steps(state);
  const doneCount = list.filter((s) => s.auto || manual[s.id]).length;
  const last = state.checkIns[0];

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm font-semibold text-brand">Hi, {me.name}</p>
        <h1 className="h-page">Your hand</h1>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Section
            title={`${hand.length} card${hand.length === 1 ? '' : 's'}`}
            action={
              <div className="flex gap-3 text-right text-sm">
                <div>
                  <div className="font-display text-xl font-bold">{fmtHours(hours)}</div>
                  <div className="text-xs text-muted">per week</div>
                </div>
                {kid && (
                  <div>
                    <div className="font-display text-xl font-bold text-emerald-800">{fmtMoney(allowance)}</div>
                    <div className="text-xs text-muted">allowance/wk</div>
                  </div>
                )}
              </div>
            }
          >
            <p className="mb-3 text-xs text-muted">
              {kid
                ? 'Hours of household work you own. Paid cards earn the allowance shown when you own the whole card and meet the agreed standard.'
                : 'Hours of household work you own. Expected personal cards and unicorn time are not counted.'}
            </p>
            {hand.length === 0 ? (
              <Empty>
                You don&apos;t hold any cards yet. Pick one from the Happy Hand below, or{' '}
                <Link to="/cards" className="font-semibold text-brand">
                  browse the deck
                </Link>
                .
              </Empty>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {hand.map((c) => (
                  <CardTile key={c.id} card={c} state={state} owner={me} />
                ))}
              </div>
            )}
          </Section>

          <Section
            title="Happy Hand: deal these next"
            action={
              <Link to="/cards?happy=1" className="text-sm font-semibold text-brand">
                All starter cards
              </Link>
            }
          >
            {nextHappy.length === 0 ? (
              <Empty>Every starter card has an owner. Nice work.</Empty>
            ) : (
              <>
                <p className="mb-3 text-sm text-muted">
                  {nextHappy.length} starter card{nextHappy.length === 1 ? '' : 's'} still unowned
                  {mine.length < nextHappy.length ? `; ${mine.length} fit your age` : ''}.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {nextHappy.slice(0, 6).map((c) => (
                    <CardTile key={c.id} card={c} state={state} owner={null} />
                  ))}
                </div>
              </>
            )}
          </Section>
        </div>

        <div className="space-y-5">
          <Section title="Getting started" action={<span className="text-sm text-muted">{doneCount}/6</span>}>
            <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-stone-100">
              <div className="h-full rounded-full bg-brand" style={{ width: `${(doneCount / 6) * 100}%` }} />
            </div>
            <ol className="space-y-3">
              {list.map((s, i) => {
                const done = s.auto || !!manual[s.id];
                return (
                  <li key={s.id} className="flex gap-3">
                    <button
                      onClick={() => !s.auto && setManual(s.id, !manual[s.id])}
                      title={s.auto ? 'Done (detected automatically)' : done ? 'Mark not done' : 'Mark done'}
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${done ? 'border-brand bg-brand text-white' : 'border-line text-muted'}`}
                    >
                      {done ? <Icon name="check" className="h-3.5 w-3.5" /> : i + 1}
                    </button>
                    <div className="min-w-0">
                      <div className={`font-semibold leading-snug ${done ? 'text-muted line-through decoration-brand/40' : ''}`}>{s.title}</div>
                      <p className="text-sm text-muted">{s.detail}</p>
                      {s.progress && <p className="text-xs font-semibold text-brand-dark">{s.progress}</p>}
                      <Link to={s.link} className="text-sm font-semibold text-brand">
                        {s.linkText} &rsaquo;
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Section>

          <Section
            title="Last check-in"
            action={
              <Link to="/check-ins" className="text-sm font-semibold text-brand">
                {last ? 'All' : 'Start one'}
              </Link>
            }
          >
            {last ? (
              <div className="space-y-2 text-sm">
                <p className="font-semibold">{fmtDate(last.heldOn)}</p>
                <p className="text-muted">
                  {last.attendees.map((id) => memberById[id]?.name).filter(Boolean).join(', ') || 'No attendees recorded'}
                </p>
                {last.wins && (
                  <p>
                    <span className="font-semibold text-emerald-700">Wins: </span>
                    {last.wins}
                  </p>
                )}
                {last.struggles && (
                  <p>
                    <span className="font-semibold text-rose-700">Struggles: </span>
                    {last.struggles}
                  </p>
                )}
                {last.redeals && (
                  <p>
                    <span className="font-semibold text-brand-dark">Re-deal: </span>
                    {last.redeals}
                  </p>
                )}
              </div>
            ) : (
              <Empty>No check-ins yet. Pick a regular time; 20 minutes a week is plenty.</Empty>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
