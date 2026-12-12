import type { FamilyFileMember } from './family';
import type { AppState, Member } from './types';

/** Demo state: the roster, nothing dealt yet. */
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
  return { members, cardStates: {}, events: [], checkIns: [] };
}
