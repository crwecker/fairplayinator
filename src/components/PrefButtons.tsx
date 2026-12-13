import { useRef, useState, type MouseEvent } from 'react';
import { useApp } from '../app/session';
import type { Card } from '../data/types';
import { nextPref, prefOf } from '../domain/prefs';
import type { CardPrefKind } from '../repo/types';
import { Icon } from './Icon';

/**
 * Per-person "favorite" (star) and "doesn't apply to me" (hide) toggles. They are
 * mutually exclusive; tapping the active one clears it. Family mode only.
 */
export function PrefButtons({ card, size = 'sm' }: { card: Card; size?: 'sm' | 'md' }) {
  const { state, me, run, familyFeatures } = useApp();
  // One change at a time: a quick double tap must not send the same kind twice.
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false); // synchronous guard: two taps can land before a re-render
  const lastTap = useRef(0); // and a double tap shouldn't undo itself even when the save is fast
  if (!familyFeatures) return null;
  const current = prefOf(state, me.id, card.id);

  function tap(e: MouseEvent, kind: CardPrefKind) {
    // Tiles are links; these buttons must not navigate.
    e.preventDefault();
    e.stopPropagation();
    const now = Date.now();
    if (inFlight.current || now - lastTap.current < 400) return;
    lastTap.current = now;
    inFlight.current = true;
    const next = nextPref(current, kind);
    setPending(true);
    void run((r) => r.setCardPref(me.id, card.id, next), next === 'hidden' ? `${card.name} hidden for you` : undefined).finally(() => {
      inFlight.current = false;
      setPending(false);
    });
  }

  const box = size === 'md' ? 'h-9 w-9' : 'h-8 w-8';
  const icon = size === 'md' ? 'h-5 w-5' : 'h-[18px] w-[18px]';
  const fav = current === 'favorite';
  const hidden = current === 'hidden';
  return (
    <span className="relative z-10 inline-flex items-center gap-0.5">
      <button
        type="button"
        onClick={(e) => tap(e, 'favorite')}
        disabled={pending}
        aria-pressed={fav}
        aria-label={fav ? `Remove ${card.name} from my favorites` : `Add ${card.name} to my favorites`}
        title={fav ? 'Favorite (tap to remove)' : 'Add to my favorites'}
        className={`inline-flex ${box} items-center justify-center rounded-full transition ${fav ? 'text-amber-500' : 'text-stone-400 hover:bg-amber-50 hover:text-amber-500'}`}
      >
        <Icon name="star" className={icon} filled={fav} />
      </button>
      <button
        type="button"
        onClick={(e) => tap(e, 'hidden')}
        disabled={pending}
        aria-pressed={hidden}
        aria-label={hidden ? `Unhide ${card.name}` : `Hide ${card.name}: doesn't apply to me`}
        title={hidden ? 'Hidden for you (tap to unhide)' : "Doesn't apply to me"}
        className={`inline-flex ${box} items-center justify-center rounded-full transition ${hidden ? 'bg-stone-200 text-ink' : 'text-stone-400 hover:bg-stone-100 hover:text-ink'}`}
      >
        <Icon name="eyeOff" className={icon} />
      </button>
    </span>
  );
}
