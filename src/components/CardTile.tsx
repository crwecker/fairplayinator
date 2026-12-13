import type { MouseEvent } from 'react';
import { Link } from 'react-router';
import { useApp } from '../app/session';
import type { Card } from '../data/types';
import type { AppState, Member } from '../repo/types';
import { SUIT_BY_ID } from '../domain/suits';
import { fmtHours, fmtMoney } from '../domain/format';
import { effectivePay } from '../domain/pay';
import { isInPlay } from '../domain/accounting';
import { prefOf } from '../domain/prefs';
import { MemberChip, SuitBadge } from './bits';
import { PrefButtons } from './PrefButtons';
import { Icon } from './Icon';

/**
 * A card in a grid. The whole tile opens the card (a stretched link); the favorite/hide
 * buttons sit above the link so tapping them never navigates.
 */
export function CardTile({
  card,
  state,
  owner,
  compact = false,
  onDelete,
}: {
  card: Card;
  state: AppState;
  owner: Member | null;
  compact?: boolean;
  /** Shows a hover/focus Delete button (pointer devices; phones swipe instead). */
  onDelete?: () => void;
}) {
  const { me, run, familyFeatures } = useApp();
  const suit = SUIT_BY_ID[card.suit];
  const inPlay = isInPlay(card, state.cardStates[card.id]);
  const pay = effectivePay(card, state.cardStates[card.id]);
  const hidden = familyFeatures && prefOf(state, me.id, card.id) === 'hidden';
  const mine = owner?.id === me.id;

  function unhide(e: MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    void run((r) => r.setCardPref(me.id, card.id, null));
  }

  return (
    <div
      className={`card-surface group relative flex flex-col overflow-hidden pl-4.5 transition hover:-translate-y-0.5 hover:shadow-md ${compact ? 'gap-1 p-3' : 'gap-2 p-3.5'} ${inPlay && !(hidden && !mine) ? '' : 'opacity-70'}`}
    >
      <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: suit.color }} aria-hidden />
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-semibold leading-snug">
          <Link to={`/cards/${card.id}`} className="after:absolute after:inset-0 group-hover:text-brand">
            {card.name}
          </Link>
        </h3>
        <SuitBadge suit={card.suit} small />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        <span>
          <strong className="text-ink">{fmtHours(card.hoursPerWeek)}</strong>/wk
        </span>
        {pay.weekly > 0 && (
          <span className="chip bg-emerald-50 px-1.5 text-[11px] text-emerald-800" title={`Allowance for owning it: ${pay.label}`}>
            {fmtMoney(pay.weekly)}/wk
          </span>
        )}
        {!compact && card.expected && <span className="chip bg-sky-50 px-1.5 text-[10px] text-sky-800">Expected of everyone</span>}
        {!compact && card.dailyGrind && <span className="chip bg-orange-50 px-1.5 text-[10px] text-orange-800">Daily grind</span>}
        {!compact && card.happyHand && <span className="chip bg-yellow-50 px-1.5 text-[10px] text-yellow-800">Happy Hand</span>}
        {!inPlay && <span className="chip bg-stone-100 px-1.5 text-[10px] text-muted">Not in play</span>}
      </div>
      {hidden && mine && <p className="text-xs font-medium text-amber-800">Hidden for you, but it&apos;s yours</p>}
      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
        {card.expected ? <span className="text-xs text-muted">Everyone does their own</span> : <MemberChip member={owner} />}
        <span className="flex items-center gap-1">
          {hidden && !mine && (
            <button type="button" onClick={unhide} className="relative z-10 rounded-full px-2 py-1 text-xs font-semibold text-brand hover:bg-brand-soft">
              Unhide
            </button>
          )}
          <PrefButtons card={card} />
          {onDelete && (
            // Pointer devices: revealed on hover/focus. Touch devices swipe instead, but the
            // button stays available to screen readers (sr-only, not display:none).
            <span className="sr-only [@media(hover:hover)]:not-sr-only">
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onDelete();
                }}
                aria-label={`Delete ${card.name}`}
                title="Delete card"
                className="relative z-10 inline-flex h-8 w-8 items-center justify-center rounded-full text-stone-400 opacity-0 transition group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-700 focus-visible:opacity-100"
              >
                <Icon name="trash" className="h-[18px] w-[18px]" />
              </button>
            </span>
          )}
        </span>
      </div>
    </div>
  );
}
