// Pure gesture rules for swipe-to-reveal rows (see SwipeRow).

/** Width of the revealed action area, in px. */
export const REVEAL = 88;
/** Movement before we decide what the gesture is. */
export const LOCK_DISTANCE = 10;

export type Intent = 'undecided' | 'horizontal' | 'vertical';

/**
 * Lock a direction once the finger has clearly moved. Horizontal only when the move is
 * mostly sideways and past the threshold, so vertical scrolling is never hijacked.
 */
export function lockIntent(dx: number, dy: number): Intent {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax > LOCK_DISTANCE && ax > ay) return 'horizontal';
  if (ay > LOCK_DISTANCE && ay >= ax) return 'vertical';
  return 'undecided';
}

/** Row offset while dragging: only to the left, never past the action width. */
export function dragOffset(startOffset: number, dx: number): number {
  return Math.max(-REVEAL, Math.min(0, startOffset + dx));
}

/** Where the row settles when the finger lifts: open past half way, else closed. */
export function settle(offset: number): number {
  return offset < -REVEAL / 2 ? -REVEAL : 0;
}

/**
 * Should the click that follows this gesture be swallowed? Only when the row ends open,
 * or the finger really dragged it left. A right swipe or a tiny wiggle stays a tap.
 */
export function suppressesClick(settled: number, minDx: number): boolean {
  return settled !== 0 || minDx < -LOCK_DISTANCE;
}
