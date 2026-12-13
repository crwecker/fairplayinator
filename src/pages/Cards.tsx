import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useApp } from '../app/session';
import { cards } from '../data/cards';
import type { SuitId } from '../data/types';
import { isDeletedCard, isInPlay } from '../domain/accounting';
import type { Card } from '../data/types';
import { fmtDate } from '../domain/format';
import { SwipeRow } from '../components/SwipeRow';
import { ConfirmDelete } from '../components/ConfirmDelete';
import { Avatar } from '../components/bits';
import { canOwn } from '../domain/age';
import { effectivePay } from '../domain/pay';
import { prefCardIds } from '../domain/prefs';
import { SUITS } from '../domain/suits';
import { CardTile } from '../components/CardTile';
import { Empty } from '../components/bits';
import { Icon } from '../components/Icon';

export function CardsPage() {
  const { state, me, memberById, familyFeatures, run, notify } = useApp();
  const [confirming, setConfirming] = useState<Card | null>(null);

  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const suit = (params.get('suit') ?? '') as SuitId | '';
  const owner = params.get('owner') ?? '';
  const grind = params.get('grind') === '1';
  const happy = params.get('happy') === '1';
  const mine = params.get('age') === '1';
  const play = params.get('play') ?? '';
  const paid = params.get('paid') === '1';
  const expected = params.get('expected') === '1';
  const favOnly = familyFeatures && params.get('fav') === '1';
  const showHidden = params.get('hidden') === '1';
  const showDeleted = familyFeatures && params.get('deleted') === '1';
  const deletedCards = cards.filter((c) => isDeletedCard(state.cardStates[c.id]));

  async function deleteCard(card: Card) {
    setConfirming(null);
    const ok = await run((r) => r.deleteCard(card.id, me.id));
    if (ok) notify(`${card.name} deleted`, { label: 'Undo', run: () => void run((r) => r.restoreCard(card.id, me.id), `${card.name} restored`) });
  }

  /** Owned cards ask first: deleting affects everyone. */
  function requestDelete(card: Card) {
    if (state.cardStates[card.id]?.ownerId) setConfirming(card);
    else void deleteCard(card);
  }
  const favorites = useMemo(() => prefCardIds(state, me.id, 'favorite'), [state, me.id]);
  const hiddenIds = useMemo(() => (familyFeatures ? prefCardIds(state, me.id, 'hidden') : new Set<string>()), [state, me.id, familyFeatures]);

  function set(key: string, value: string | null) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return cards.filter((c) => {
      const cs = state.cardStates[c.id];
      if (isDeletedCard(cs)) return false;
      if (suit && c.suit !== suit) return false;
      if (owner === 'unowned' && cs?.ownerId) return false;
      if (owner && owner !== 'unowned' && cs?.ownerId !== owner) return false;
      if (grind && !c.dailyGrind) return false;
      if (happy && !c.happyHand) return false;
      if (mine && !canOwn(c, me)) return false;
      if (paid && effectivePay(c, cs).weekly <= 0) return false;
      if (expected && !c.expected) return false;
      if (play === 'in' && !isInPlay(c, cs)) return false;
      if (play === 'out' && isInPlay(c, cs)) return false;
      if (needle && !`${c.name} ${c.summary}`.toLowerCase().includes(needle)) return false;
      if (favOnly && !favorites.has(c.id)) return false;
      return true;
    });
  }, [q, suit, owner, grind, happy, mine, play, paid, expected, favOnly, favorites, state.cardStates, me]);

  // Hidden for me: out of the list unless "show hidden" is on, but never hide my own cards.
  const isHiddenForMe = (id: string) => hiddenIds.has(id) && state.cardStates[id]?.ownerId !== me.id;
  const hiddenCount = filtered.filter((c) => isHiddenForMe(c.id)).length;
  const visible = showHidden ? filtered : filtered.filter((c) => !isHiddenForMe(c.id));

  const anyFilter = q || suit || owner || grind || happy || mine || play || paid || expected || favOnly;

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <h1 className="h-page">Cards</h1>
        <p className="text-sm text-muted">
          {visible.length} of {cards.length}
        </p>
      </div>

      <div className="card-surface space-y-3 p-3 sm:p-4">
        <div className="relative">
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            className="input pl-9"
            placeholder="Search cards"
            type="search"
            value={q}
            onChange={(e) => set('q', e.target.value)}
            aria-label="Search cards"
          />
        </div>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          <SuitPill active={!suit} onClick={() => set('suit', null)} label="All suits" />
          {SUITS.map((s) => (
            <SuitPill key={s.id} active={suit === s.id} onClick={() => set('suit', suit === s.id ? null : s.id)} label={s.label} color={s.color} />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <select className="input sm:w-auto" value={owner} onChange={(e) => set('owner', e.target.value || null)} aria-label="Owner">
            <option value="">Any owner</option>
            <option value="unowned">Unowned</option>
            {state.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id === me.id ? `${m.name} (me)` : m.name}
              </option>
            ))}
          </select>
          <select className="input sm:w-auto" value={play} onChange={(e) => set('play', e.target.value || null)} aria-label="In play">
            <option value="">In play or not</option>
            <option value="in">In play</option>
            <option value="out">Not in play</option>
          </select>
          <Toggle on={grind} onClick={() => set('grind', grind ? null : '1')} label="Daily grind" />
          <Toggle on={happy} onClick={() => set('happy', happy ? null : '1')} label="Happy Hand" />
          <Toggle on={mine} onClick={() => set('age', mine ? null : '1')} label="I can own at my age" />
          <Toggle on={paid} onClick={() => set('paid', paid ? null : '1')} label="Paid" />
          <Toggle on={expected} onClick={() => set('expected', expected ? null : '1')} label="Expected" />
          {familyFeatures && <Toggle on={favOnly} onClick={() => set('fav', favOnly ? null : '1')} label="★ My favorites" />}
          {familyFeatures && (hiddenCount > 0 || showHidden) && (
            <Toggle on={showHidden} onClick={() => set('hidden', showHidden ? null : '1')} label={`Show hidden (${hiddenCount})`} />
          )}
          {anyFilter && (
            <button className="btn-ghost text-xs" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
              Clear filters
            </button>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <Empty>{favOnly ? 'No favorites yet. Tap the star on a card to add it here.' : 'No cards match those filters.'}</Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((c) => {
            const ownerId = state.cardStates[c.id]?.ownerId;
            return (
              <SwipeRow key={c.id} enabled={familyFeatures} actionLabel="Delete" onAction={() => requestDelete(c)} className="flex rounded-2xl">
                <CardTile
                  card={c}
                  state={state}
                  owner={ownerId ? (memberById[ownerId] ?? null) : null}
                  onDelete={familyFeatures ? () => requestDelete(c) : undefined}
                />
              </SwipeRow>
            );
          })}
        </div>
      )}

      {familyFeatures && (
        <div className="text-center">
          <button className="btn-ghost text-sm" onClick={() => set('deleted', showDeleted ? null : '1')} aria-expanded={showDeleted}>
            {showDeleted ? 'Hide deleted cards' : `Deleted cards (${deletedCards.length})`}
          </button>
        </div>
      )}
      {showDeleted && <DeletedCards list={deletedCards} />}

      {confirming && (
        <ConfirmDelete
          text={`${confirming.name} is owned by ${memberById[state.cardStates[confirming.id]?.ownerId ?? '']?.name ?? 'someone'}. Delete it for everyone?`}
          onCancel={() => setConfirming(null)}
          onConfirm={() => deleteCard(confirming)}
        />
      )}
    </div>
  );
}

function DeletedCards({ list }: { list: Card[] }) {
  const { state, me, memberById, run } = useApp();
  return (
    <section className="card-surface p-4" aria-label="Deleted cards">
      <h2 className="h-section mb-1">Deleted cards</h2>
      <p className="mb-3 text-sm text-muted">Deleted for the whole family. Restoring brings back the owner and everything else.</p>
      {list.length === 0 ? (
        <Empty>Nothing deleted.</Empty>
      ) : (
        <ul className="divide-y divide-line">
          {list.map((c) => {
            const cs = state.cardStates[c.id];
            const by = cs?.deletedBy ? memberById[cs.deletedBy] : null;
            const owner = cs?.ownerId ? memberById[cs.ownerId] : null;
            return (
              <li key={c.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{c.name}</div>
                  <div className="flex flex-wrap items-center gap-1 text-xs text-muted">
                    Deleted{by ? ` by ${by.name}` : ''}
                    {cs?.deletedAt ? ` on ${fmtDate(cs.deletedAt)}` : ''}
                    {owner && (
                      <>
                        {' '}
                        · owner <Avatar member={owner} size={14} /> {owner.name}
                      </>
                    )}
                  </div>
                </div>
                <button className="btn-secondary px-3 py-1.5" onClick={() => run((r) => r.restoreCard(c.id, me.id), `${c.name} restored`)}>
                  Restore
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function SuitPill({ active, onClick, label, color }: { active: boolean; onClick: () => void; label: string; color?: string }) {
  return (
    <button
      onClick={onClick}
      className={`shrink-0 rounded-full border px-3 py-1 text-sm font-semibold transition ${active ? 'text-white' : 'bg-white text-ink'}`}
      style={active ? { background: color ?? 'var(--color-ink)', borderColor: color ?? 'var(--color-ink)' } : { borderColor: 'var(--color-line)' }}
      aria-pressed={active}
    >
      {label}
    </button>
  );
}

function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-xl border px-3 py-2 text-sm font-semibold transition ${on ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line bg-white text-muted'}`}
    >
      {on ? '✓ ' : ''}
      {label}
    </button>
  );
}
