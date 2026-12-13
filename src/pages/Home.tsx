import { Link } from 'react-router';
import { useApp } from '../app/session';
import { cards } from '../data/cards';
import { handOf, isDeletedCard, isKid, potentialAllowance, sumHours } from '../domain/accounting';
import { prefCardIds } from '../domain/prefs';
import { fmtDate, fmtHours, fmtMoney } from '../domain/format';
import { CardTile } from '../components/CardTile';
import { Empty, Section } from '../components/bits';
import { Icon, type IconName } from '../components/Icon';

const SHORTCUTS: { to: string; label: string; hint: string; icon: IconName }[] = [
  { to: '/cards', label: 'Browse cards', hint: 'Take or deal a card', icon: 'cards' },
  { to: '/chores', label: 'Chores', hint: 'Log a paid one-off job', icon: 'chores' },
  { to: '/accounting', label: 'Balance', hint: 'Hours per person', icon: 'scale' },
  { to: '/playbook', label: 'Playbook', hint: 'How we play', icon: 'book' },
];

export function HomePage() {
  const { state, me, memberById, familyFeatures } = useApp();
  const favIds = prefCardIds(state, me.id, 'favorite');
  const favorites = cards.filter((c) => favIds.has(c.id) && !isDeletedCard(state.cardStates[c.id]));
  const hand = handOf(cards, state, me.id);
  const hours = sumHours(hand, state);
  const kid = isKid(me);
  const allowance = kid ? (potentialAllowance(cards, state).byKid[me.id]?.total ?? 0) : 0;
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
                You don&apos;t hold any cards yet.{' '}
                <Link to="/cards" className="font-semibold text-brand">
                  Browse the deck
                </Link>{' '}
                to take one, or ask to be dealt one at the next check-in.
              </Empty>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {hand.map((c) => (
                  <CardTile key={c.id} card={c} state={state} owner={me} />
                ))}
              </div>
            )}
          </Section>

          {familyFeatures && (
            <Section
              title="My favorites"
              action={
                favorites.length > 0 ? (
                  <Link to="/cards?fav=1" className="text-sm font-semibold text-brand">
                    All
                  </Link>
                ) : undefined
              }
            >
              {favorites.length === 0 ? (
                <Empty>
                  Tap the <span aria-hidden>☆</span> star on any card to keep it here, for cards you check often or want to take next.
                </Empty>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {favorites.map((c) => {
                    const ownerId = state.cardStates[c.id]?.ownerId;
                    return <CardTile key={c.id} card={c} state={state} owner={ownerId ? (memberById[ownerId] ?? null) : null} compact />;
                  })}
                </div>
              )}
            </Section>
          )}
        </div>

        <div className="space-y-5">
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

          <Section title="Jump to">
            <ul className="grid grid-cols-2 gap-2">
              {SHORTCUTS.map((sc) => (
                <li key={sc.to}>
                  <Link
                    to={sc.to}
                    className="flex h-full items-start gap-2 rounded-xl border border-line bg-white p-3 transition hover:border-brand hover:bg-brand-soft/40"
                  >
                    <Icon name={sc.icon} className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{sc.label}</span>
                      <span className="block text-xs text-muted">{sc.hint}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>
    </div>
  );
}
