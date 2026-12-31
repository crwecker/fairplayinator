import { useRef, useState, type MouseEvent } from 'react';
import { useApp } from '../app/session';
import type { Card } from '../data/types';
import { nextPref, prefOf } from '../domain/prefs';
import type { CardPrefKind } from '../repo/types';
import { Icon } from './Icon';

/** This person's preference for a card (or a chore, by its choreKey), and what tapping a button does. */
function usePref(id: string, name: string) {
  const { state, me, run } = useApp();
  // One change at a time: a quick double tap must not send the same kind twice.
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false); // synchronous guard: two taps can land before a re-render
  const lastTap = useRef(0); // and a double tap shouldn't undo itself even when the save is fast
  const current = prefOf(state, me.id, id);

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
    void run((r) => r.setCardPref(me.id, id, next), next === 'hidden' ? `${name} hidden for you` : undefined).finally(() => {
      inFlight.current = false;
      setPending(false);
    });
  }
  return { current, pending, tap };
}

const BOX = { sm: 'h-8 w-8', md: 'h-9 w-9' };
const ICON = { sm: 'h-[18px] w-[18px]', md: 'h-5 w-5' };

function Star({ name, size, pref }: { name: string; size: 'sm' | 'md'; pref: ReturnType<typeof usePref> }) {
  const fav = pref.current === 'favorite';
  return (
    <button
      type="button"
      onClick={(e) => pref.tap(e, 'favorite')}
      disabled={pref.pending}
      aria-pressed={fav}
      aria-label={fav ? `Remove ${name} from my favorites` : `Add ${name} to my favorites`}
      title={fav ? 'Favorite (tap to remove)' : 'Add to my favorites'}
      className={`inline-flex ${BOX[size]} shrink-0 items-center justify-center rounded-full transition ${fav ? 'text-amber-500' : 'text-stone-400 hover:bg-amber-50 hover:text-amber-500'}`}
    >
      <Icon name="star" className={ICON[size]} filled={fav} />
    </button>
  );
}

/** Just the per-person star, for chores. Family mode only. */
export function StarButton({ id, name }: { id: string; name: string }) {
  const { familyFeatures } = useApp();
  const pref = usePref(id, name);
  return familyFeatures ? <Star name={name} size="md" pref={pref} /> : null;
}

/**
 * Per-person "favorite" (star) and "doesn't apply to me" (hide) toggles. They are
 * mutually exclusive; tapping the active one clears it. Family mode only.
 */
export function PrefButtons({ card, size = 'sm' }: { card: Card; size?: 'sm' | 'md' }) {
  const { familyFeatures } = useApp();
  const pref = usePref(card.id, card.name);
  if (!familyFeatures) return null;
  const hidden = pref.current === 'hidden';
  return (
    <span className="relative z-10 inline-flex items-center gap-0.5">
      <Star name={card.name} size={size} pref={pref} />
      <button
        type="button"
        onClick={(e) => pref.tap(e, 'hidden')}
        disabled={pref.pending}
        aria-pressed={hidden}
        aria-label={hidden ? `Unhide ${card.name}` : `Hide ${card.name}: doesn't apply to me`}
        title={hidden ? 'Hidden for you (tap to unhide)' : "Doesn't apply to me"}
        className={`inline-flex ${BOX[size]} items-center justify-center rounded-full transition ${hidden ? 'bg-stone-200 text-ink' : 'text-stone-400 hover:bg-stone-100 hover:text-ink'}`}
      >
        <Icon name="eyeOff" className={ICON[size]} />
      </button>
    </span>
  );
}
