import { MockRepo } from './mockRepo';
import { buildSeedState } from './mockSeed';
import { familyRoster } from './family';
import { SupabaseRepo } from './supabaseRepo';
import type { Repo } from './types';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export function createRepo(): Repo {
  if (url && key) return new SupabaseRepo(url, key);
  return new MockRepo({ storage: window.localStorage, seed: () => buildSeedState(familyRoster()) });
}
