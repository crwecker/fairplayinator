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
  /** Who did it. */
  memberId: string;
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
  memberId: string;
  amountCents: number;
  paidBy: string | null;
  paidAt: string;
  note: string;
}

export interface ChoresState {
  chores: Chore[];
  /** Newest first (server caps at 1000). */
  logs: ChoreLog[];
  /** Newest first. */
  payouts: ChorePayout[];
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
  /** fp_get_chores */
  getChores(): Promise<ChoresState>;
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
  /** fp_mark_chores_paid: parents only; pays all unpaid logs of a member. Returns cents paid. */
  markChoresPaid(memberId: string, note: string, byId: string): Promise<number>;
}

export class ChoresUnavailableError extends Error {
  constructor() {
    super('Run supabase/migrations/0003_chores.sql in the Supabase SQL editor to turn on chores.');
    this.name = 'ChoresUnavailableError';
  }
}
