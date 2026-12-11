import { Link } from 'react-router';
import type { Card } from '../data/types';
import type { AppState, Member } from '../repo/types';
import { SUIT_BY_ID } from '../domain/suits';
import { fmtHours, fmtMoney } from '../domain/format';
import { effectivePay } from '../domain/pay';
import { isInPlay } from '../domain/accounting';
import { MemberChip, SuitBadge } from './bits';

export function CardTile({ card, state, owner }: { card: Card; state: AppState; owner: Member | null }) {
  const suit = SUIT_BY_ID[card.suit];
  const inPlay = isInPlay(card, state.cardStates[card.id]);
  const pay = effectivePay(card, state.cardStates[card.id]);
  return (
    <Link
      to={`/cards/${card.id}`}
      className={`card-surface group relative flex flex-col gap-2 overflow-hidden p-3.5 pl-4.5 transition hover:-translate-y-0.5 hover:shadow-md ${inPlay ? '' : 'opacity-70'}`}
    >
      <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: suit.color }} aria-hidden />
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-semibold leading-snug group-hover:text-brand">{card.name}</h3>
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
        {card.expected && <span className="chip bg-sky-50 px-1.5 text-[10px] text-sky-800">Expected of everyone</span>}
        {card.dailyGrind && <span className="chip bg-orange-50 px-1.5 text-[10px] text-orange-800">Daily grind</span>}
        {card.happyHand && <span className="chip bg-yellow-50 px-1.5 text-[10px] text-yellow-800">Happy Hand</span>}
        {!inPlay && <span className="chip bg-stone-100 px-1.5 text-[10px] text-muted">Not in play</span>}
      </div>
      <div className="mt-auto pt-1">
        {card.expected ? <span className="text-xs text-muted">Everyone does their own</span> : <MemberChip member={owner} />}
      </div>
    </Link>
  );
}
