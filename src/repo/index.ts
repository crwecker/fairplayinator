import { MockRepo } from './mockRepo';
import { buildSeedState } from './mockSeed';
import { familyRoster } from './family';
import { SupabaseRepo } from './supabaseRepo';
import { normalizeSupabaseUrl } from './supabaseUrl';
import type { Repo } from './types';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** A repo to run the app with, or a setup problem to show instead of the app. */
export type RepoResult = { repo: Repo } | { configError: string };

export function createRepo(): RepoResult {
  if (url && key) {
    const normalized = normalizeSupabaseUrl(url);
    if (!normalized.ok) return { configError: normalized.error };
    return { repo: new SupabaseRepo(normalized.url, key) };
  }
  return { repo: new MockRepo({ storage: window.localStorage, seed: () => buildSeedState(familyRoster()) }) };
}
