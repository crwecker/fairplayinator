import type { Repo } from '../repo/types';
import { SupabaseRepo } from '../repo/supabaseRepo';
import { MockRepo } from '../repo/mockRepo';
import { MockChoresRepo, mockChoresKey } from './mockChoresRepo';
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
        : new MockChoresRepo({
            storage: window.localStorage,
            // getState also checks the session, so chores need a signed-in family too.
            getMembers: async () => (await repo.getState()).members,
            storageKey: () => mockChoresKey(repo instanceof MockRepo ? repo.familyId() : null),
          });
    cache.set(repo, r);
  }
  return r;
}
