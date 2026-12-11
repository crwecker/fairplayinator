import type { BaselineSplit } from '../data/types';
import type { BaselineShare, Member } from '../repo/types';

/**
 * Map slot-keyed placeholder baselines onto real members. Slots with no member are
 * folded proportionally into the members that are present (largest remainder keeps
 * the total at exactly 100). If no slot in a split has a member, the card is skipped.
 */
export function mapPlaceholders(
  placeholders: Record<string, BaselineSplit>,
  members: Member[],
): Record<string, BaselineShare[]> {
  const bySlot = new Map(members.filter((m) => m.slot).map((m) => [m.slot!, m.id]));
  const out: Record<string, BaselineShare[]> = {};
  for (const [cardId, split] of Object.entries(placeholders)) {
    const entries = Object.entries(split).filter(([, pct]) => (pct ?? 0) > 0) as [string, number][];
    if (entries.length === 0) {
      out[cardId] = [];
      continue;
    }
    const present = entries
      .map(([slot, pct]) => ({ memberId: bySlot.get(slot as never), pct }))
      .filter((e): e is { memberId: string; pct: number } => Boolean(e.memberId));
    const sum = present.reduce((a, e) => a + e.pct, 0);
    if (sum === 0) continue;
    const raw = present.map((e) => ({ memberId: e.memberId, exact: (e.pct * 100) / sum }));
    const floors = raw.map((r) => ({ memberId: r.memberId, percent: Math.floor(r.exact), frac: r.exact % 1 }));
    let left = 100 - floors.reduce((a, f) => a + f.percent, 0);
    for (const f of [...floors].sort((a, b) => b.frac - a.frac)) {
      if (left <= 0) break;
      f.percent += 1;
      left -= 1;
    }
    out[cardId] = floors.filter((f) => f.percent > 0).map(({ memberId, percent }) => ({ memberId, percent }));
  }
  return out;
}
