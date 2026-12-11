import { MockRepo } from './mockRepo';
import { buildSeedState } from './mockSeed';
import { familyRoster } from './family';
import { SupabaseRepo } from './supabaseRepo';
import { cleanSupabaseKey, normalizeSupabaseUrl } from './supabaseUrl';
import type { Repo } from './types';

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const key = cleanSupabaseKey((import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '');

/** A repo to run the app with, or a setup problem to show instead of the app. */
export type RepoResult = { repo: Repo } | { configError: string };

export function createRepo(): RepoResult {
  if (!url && !key) {
    return { repo: new MockRepo({ storage: window.localStorage, seed: () => buildSeedState(familyRoster()) }) };
  }
  if (!url || !key) {
    const missing = url ? 'VITE_SUPABASE_ANON_KEY' : 'VITE_SUPABASE_URL';
    return {
      configError: `Only one of the two Supabase settings is set: ${missing} is missing. Set both (or neither, for demo mode).`,
    };
  }
  const normalized = normalizeSupabaseUrl(url);
  if (!normalized.ok) return { configError: normalized.error };
  return { repo: new SupabaseRepo(normalized.url, key) };
}
