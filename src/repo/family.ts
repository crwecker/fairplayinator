// Roster used to seed MOCK MODE. family.local.json (gitignored) overrides the committed
// made-up example; import.meta.glob keeps the build working when the local file is absent.

import example from '../../family.example.json';
import type { SlotId } from '../data/types';
import type { Role } from './types';

export interface FamilyFileMember {
  name: string;
  role: Role;
  birthYear?: number | null;
  slot?: SlotId | null;
  color: string;
}

interface FamilyFile {
  members: FamilyFileMember[];
}

const local = import.meta.glob<FamilyFile>('/family.local.json', { eager: true, import: 'default' });

export function familyRoster(): FamilyFileMember[] {
  const override = Object.values(local)[0];
  return (override ?? (example as FamilyFile)).members;
}
