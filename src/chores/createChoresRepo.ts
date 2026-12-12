import type { Repo } from '../repo/types';
import { SupabaseRepo } from '../repo/supabaseRepo';
import { MockChoresRepo } from './mockChoresRepo';
import { SupabaseChoresRepo } from './supabaseChoresRepo';
import type { ChoresRepo } from './types';

const cache = new WeakMap<Repo, ChoresRepo>();

/** The chores backend matching the main repo (mock or Supabase), one per repo. */
export function choresRepoFor(repo: Repo): ChoresRepo {
  let r = cache.get(repo);
  if (!r) {
    r =
      repo instanceof SupabaseRepo
        ? new SupabaseChoresRepo(repo)
        : new MockChoresRepo({ storage: window.localStorage, getMembers: async () => (await repo.getState()).members });
    cache.set(repo, r);
  }
  return r;
}
