# Fairplayinator

Family web app for the Fair Play household system. Static site (Vite + React 19 + TS strict +
Tailwind v4, HashRouter) on GitHub Pages; shared state in Supabase via session-checked
SECURITY DEFINER RPCs.

## Commands

- `npm run dev`: mock mode (no Supabase env), family `Demo`, passphrase `demo passphrase`
- `npm run lint`, `npm run typecheck`, `npm test` (vitest), `npm run build`
- `npm run build && npm run screenshots`: Playwright captures into `docs/screenshots/`

## Layout

- `src/data/types.ts`, `src/data/cards/<suit>.ts`: the static deck. Card ids are database keys:
  never rename one once shipped. (The Baseline page was removed; the database's baseline
  tables and RPCs remain but the client doesn't use them.)
- `src/repo/types.ts`: `AppState` + `Repo` contract; `mockRepo.ts` (localStorage) and
  `supabaseRepo.ts` (RPC) implement it. Method names map 1:1 to `fp_*` functions.
- `src/domain/`: pure logic (validation, accounting, allowance pay, age fit) with tests.
- `supabase/migrations/0001_init.sql`: tables, RLS, RPCs; `0002_card_pay.sql`: parent allowance
  overrides (`card_state.pay_cents`, `fp_set_card_pay`). Never edit an applied migration; add a
  new numbered file. Validation there must match `src/domain/validation.ts`; change both together.
- Cards: `expected: true` = personal responsibility (never dealt, paid or counted as workload);
  `pay` = default allowance for a kid owning the whole card (only kid-ownable household cards;
  `src/data/deck.test.ts` enforces the rules). Hours are the workload measure; there is no
  hire-out dollar figure.
- CPE and minimum standard are edited in place per family. `src/domain/cardText.ts` picks the
  family's text (`card_state.conception/planning/execution` from `0005_card_cpe.sql`, and
  `agreed_msc`, one point per line) over the deck's; null or blank means the deck's. Show card
  text through it, not straight from the deck.
- Pages take `cards` / `cardsById` from `useApp()`: the family's deck (`src/domain/familyDeck.ts`),
  i.e. built-in cards with `card_state.details` applied plus added cards (`card_state.custom`, ids
  `custom-<uuid>`; `0006_custom_cards.sql`). Don't import `src/data/cards` in pages except for a
  card's original values. The server doesn't know the deck, so the client passes `expected`.
- `src/pages/`, `src/components/`: UI. Mobile-first; check 390px and 1440px.

## Rules

- **Copyright:** never copy or closely paraphrase text from *Fair Play* (the book or its
  materials). All card descriptions and Playbook text are our own words. Keep the credit
  ("Based on Fair Play by Eve Rodsky (2019)", linking https://www.fairplaylife.com) visible.
- **Privacy:** the repo is public. No real family names, ages or birth years anywhere in it.
  Use the made-up `family.example.json`; `family.local.json` is gitignored.
- Never commit real Supabase values; they come from GitHub Actions variables at build time.
- The family passphrase is the only access control. Don't add features that imply stronger security.
- Multi-family (0004): every RPC takes `p_session` first and derives the family ONLY from it
  (`fp__session`); every query filters `family_id = v_family`; member references are composite
  FKs `(family_id, member)`. New migrations must keep that. 0001-0003 refuse to run after 0004.

## Chores

- One-off paid chores live in `src/chores/` (types, validation, earnings, starter list,
  `ChoresRepo` with mock + Supabase implementations, page) and
  `supabase/migrations/0003_chores.sql` (depends only on 0001; read via `fp_get_chores`, not
  `fp_get_state`). Keep `src/chores/validation.ts` and the SQL in sync, and keep
  `starterChores.ts` in sync with the seed list in 0003.
- Starred chores are per person and live in `card_pref` (0004) under `chore-<uuid>`
  (`choreKey` in `src/domain/prefs.ts`), so never give a card an id starting with `chore-`.
