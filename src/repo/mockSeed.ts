import { baselinePlaceholders } from '../data/baseline-placeholders';
import { mapPlaceholders } from '../domain/baselineMapping';
import type { FamilyFileMember } from './family';
import type { AppState, Member } from './types';

/** Demo state: the roster plus slot-mapped placeholder baselines, nothing dealt yet. */
export function buildSeedState(
  roster: FamilyFileMember[],
  newId: () => string = () => crypto.randomUUID(),
  now: Date = new Date(),
): AppState {
  const at = now.toISOString();
  const members: Member[] = roster.map((r) => ({
    id: newId(),
    name: r.name,
    role: r.role,
    birthYear: r.birthYear ?? null,
    slot: r.slot ?? null,
    color: r.color,
    createdAt: at,
  }));
  const baselines: AppState['baselines'] = {};
  for (const [cardId, shares] of Object.entries(mapPlaceholders(baselinePlaceholders, members))) {
    baselines[cardId] = { cardId, isPlaceholder: true, shares, updatedAt: at };
  }
  return { members, cardStates: {}, baselines, events: [], checkIns: [] };
}
