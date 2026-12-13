import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { REVEAL, dragOffset, lockIntent, settle, suppressesClick, type Intent } from './swipe';

// Only one row is open at a time: opening one closes the previous.
let closeOpenRow: (() => void) | null = null;

/** Elements that must never start a swipe (taps on them stay taps). */
const NO_SWIPE = 'button, input, select, textarea, label, [data-no-swipe]';

/**
 * Swipe left (touch/pen) to reveal a red action button behind the row. Uses
 * touch-action: pan-y so the browser keeps vertical scrolling; we only take over after
 * a clear horizontal move. Mouse users get `desktopAction` instead (hover / focus).
 */
export function SwipeRow({
  children,
  actionLabel,
  onAction,
  enabled,
  className = '',
}: {
  children: ReactNode;
  actionLabel: string;
  onAction: () => void;
  enabled: boolean;
  className?: string;
}) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const g = useRef<{ x: number; y: number; start: number; intent: Intent; id: number; minDx: number } | null>(null);
  // Swallow only the click that the browser fires at the end of a real swipe.
  const suppressClick = useRef(false);
  const suppressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const open = offset !== 0;
  const close = useCallback(() => setOffset(0), []);

  // Tap anywhere else closes this row.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: globalThis.PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOffset(0);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  if (!enabled) return <div className={className}>{children}</div>;

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    suppressClick.current = false; // a new gesture: never carry over a stale suppression
    if (e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement).closest(NO_SWIPE)) return;
    g.current = { x: e.clientX, y: e.clientY, start: offset, intent: 'undecided', id: e.pointerId, minDx: 0 };
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const s = g.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (s.intent === 'undecided') {
      s.intent = lockIntent(dx, dy);
      if (s.intent === 'vertical') {
        g.current = null; // let the page scroll
        return;
      }
      if (s.intent !== 'horizontal') return;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // pointer already gone (or synthetic); dragging still works without capture
      }
      setDragging(true);
      if (closeOpenRow && closeOpenRow !== close) closeOpenRow();
    }
    s.minDx = Math.min(s.minDx, dx);
    setOffset(dragOffset(s.start, dx));
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    const s = g.current;
    g.current = null;
    if (!s || s.id !== e.pointerId) return;
    if (s.intent === 'horizontal') {
      setDragging(false);
      const next = settle(dragOffset(s.start, e.clientX - s.x));
      // Suppress the trailing click only if the row ends open or was really dragged left.
      suppressClick.current = suppressesClick(next, s.minDx);
      if (suppressTimer.current) clearTimeout(suppressTimer.current);
      suppressTimer.current = setTimeout(() => (suppressClick.current = false), 400);
      closeOpenRow = next ? close : closeOpenRow === close ? null : closeOpenRow;
      setOffset(next);
    }
  }

  return (
    // Clip only while the track is moving or open, so the tile's hover shadow isn't cut off.
    <div ref={root} className={`relative ${open || dragging ? 'overflow-hidden' : ''} ${className}`}>
      {(open || dragging) && (
      <button
        type="button"
        onClick={() => {
          setOffset(0);
          onAction();
        }}
        className="absolute inset-y-0 right-0 flex items-center justify-center bg-rose-600 text-sm font-bold text-white"
        style={{ width: REVEAL }}
      >
        {actionLabel}
      </button>
      )}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={(e) => {
          // A swipe that ends over a link must not also open it.
          if (suppressClick.current || open) {
            suppressClick.current = false;
            if (open) setOffset(0);
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        className={`relative flex w-full flex-col *:flex-1 ${dragging ? '' : 'transition-transform duration-200'}`}
        style={{ transform: `translateX(${offset}px)`, touchAction: 'pan-y' }}
      >
        {children}
      </div>
    </div>
  );
}
