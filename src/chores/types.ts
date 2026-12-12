// One-off chores: jobs outside the Fair Play deck (wash the car, rake leaves...).
// Kids log each time they do one; each chore has a price per time. Kept separate from
// the main AppState/Repo so it can evolve (and migrate: 0003_chores.sql) on its own.
// fp_get_chores returns ChoresState as jsonb with exactly these camelCase keys.

export interface Chore {
  id: string;
  name: string;
  /** Price per time, in cents. */
  priceCents: number;
  /** Optional hint, e.g. "12+" or "needs a ladder". */
  note: string;
  archived: boolean;
  createdBy: string | null;
  createdAt: string;
}

export interface ChoreLog {
  id: string;
  choreId: string;
  /** Who did it; null if that person was removed from the family (history is kept). */
  memberId: string | null;
  /** Local date it was done, YYYY-MM-DD. */
  doneOn: string;
  /** Price at the time of logging, in cents. */
  priceCents: number;
  note: string;
  /** Who logged it (may differ from memberId). */
  loggedBy: string | null;
  createdAt: string;
  /** Set once a parent marks it paid. */
  payoutId: string | null;
}

export interface ChorePayout {
  id: string;
  /** null if that person was removed from the family. */
  memberId: string | null;
  amountCents: number;
  paidBy: string | null;
  paidAt: string;
  note: string;
}

/** Per-member totals computed over ALL logs (not just the returned window). */
export interface ChoreTotals {
  memberId: string;
  /** Cents for chores done in the requested week (paid or not). */
  thisWeekCents: number;
  /** Cents logged but not yet paid out. */
  unpaidCents: number;
  unpaidCount: number;
  logCount: number;
  /** All-time cents paid out. */
  paidCents: number;
}

export interface ChoresState {
  /** Sorted: active first, then price high to low, then name. */
  chores: Chore[];
  /** Newest first by createdAt (server returns at most 1000; totals cover everything). */
  logs: ChoreLog[];
  /** Newest first. */
  payouts: ChorePayout[];
  /** One entry per current member. */
  totals: ChoreTotals[];
}

export interface ChoreInput {
  name: string;
  priceCents: number;
  note: string;
}

export interface ChoreLogInput {
  choreId: string;
  memberId: string;
  doneOn: string;
  note: string;
}

/**
 * Each method maps 1:1 to an fp_* RPC in 0003_chores.sql. `byId` is the acting member.
 * Rejects with RepoError ('unauthorized' | 'locked' | 'invalid' | 'network'), or with
 * ChoresUnavailableError when the 0003 migration hasn't been run.
 */
export interface ChoresRepo {
  /** fp_get_chores: weekStart is the local Monday (YYYY-MM-DD) for thisWeekCents. */
  getChores(weekStart: string): Promise<ChoresState>;
  /** fp_add_chore: anyone. Returns the new chore id. */
  addChore(input: ChoreInput, byId: string): Promise<string>;
  /** fp_update_chore: parents only. */
  updateChore(id: string, input: ChoreInput, byId: string): Promise<void>;
  /** fp_set_chore_archived: parents only. */
  setChoreArchived(id: string, archived: boolean, byId: string): Promise<void>;
  /** fp_log_chore: anyone, for anyone. Stores the chore's current price. Returns the log id. */
  logChore(input: ChoreLogInput, byId: string): Promise<string>;
  /** fp_delete_chore_log: the person who logged it, or a parent; unpaid entries only. */
  deleteChoreLog(logId: string, byId: string): Promise<void>;
  /**
   * fp_mark_chores_paid: parents only; pays all unpaid logs of a member. expectedCents is
   * the balance the parent saw; a mismatch is refused ("Balance changed, check again").
   * Returns cents paid.
   */
  markChoresPaid(memberId: string, expectedCents: number, note: string, byId: string): Promise<number>;
}

export class ChoresUnavailableError extends Error {
  constructor() {
    super('Run supabase/migrations/0003_chores.sql in the Supabase SQL editor to turn on chores.');
    this.name = 'ChoresUnavailableError';
  }
}
