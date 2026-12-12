# Fairplayinator

A small family web app for sharing the work of running a seven-person home with the
**Fair Play** system.

> Based on [*Fair Play* by Eve Rodsky (2019)](https://www.fairplaylife.com). This is an
> unofficial family tool. Every card description and explanation in this repo is written in
> our own words; nothing is copied from the book. Read the book for the real thing.

The app holds a deck of household "cards" (dishes, school rides, birthdays, wild cards,
unicorn space…). Each card has hours per week, the three parts of ownership (conception,
planning, execution), example minimum standards, tips, an age fit, and for household cards a
kid can own, a default weekly allowance. Personal responsibilities (own room, own laundry, own
homework…) are "expected" cards: everyone does their own, unpaid and outside the workload math.
Parents can change any card's allowance in the app.
The family records who does each card today (the baseline), deals cards to owners, agrees a
standard for each one, and holds weekly check-ins. A balance page compares workload before and
after.

![Home on desktop](docs/screenshots/home-desktop.png)

## Pages

Home (your hand, Happy Hand cards to deal next, getting-started checklist, last check-in) ·
Cards (filter and search) · Card detail (CPE, standards, notes, take / deal / release, in or out
of play, history) · Baseline (who does what today, editable splits) · Balance (hours
per person, kids' potential allowance, baseline vs. ownership, unicorn space) · Playbook (the system in our own words) ·
Check-ins · Family (roster editor) · Login.

Screenshots of each page at 1440×900 and 390×844 are in [`docs/screenshots/`](docs/screenshots/).

## Local development (mock mode)

Requires Node 24.

```sh
npm install
npm run dev        # http://localhost:5173, passcode "demo"
```

With `VITE_SUPABASE_URL` unset the app runs in **mock mode**: data lives in this browser's
localStorage, the passcode is `demo`, and a banner says so. Mock mode is seeded from
`family.example.json` (a made-up household) plus the placeholder baselines. To try your own
roster locally, copy it to `family.local.json` (gitignored); it overrides the example in mock
mode only. To reset the demo, clear the site's localStorage.

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run build && npm run screenshots   # Playwright, writes docs/screenshots/*.png
```

(`npx playwright install chromium` once before taking screenshots.)

## Architecture

- **Static site** on GitHub Pages: Vite + React 19 + TypeScript + Tailwind v4, `HashRouter`, and
  relative asset paths (`base: './'`), so the same build works at
  `<user>.github.io/fairplayinator/` and later at a custom domain.
- **Deck** is static TypeScript in `src/data/cards/*.ts`. Card ids are stable database keys.
- **Shared state** is in Supabase (free tier), called from the browser with the public anon key.
  Tables have Row Level Security on with no policies, so the anon key cannot touch them
  directly. Every read and write goes through `SECURITY DEFINER` RPC functions (`fp_*`) that
  first check the family passcode against a bcrypt hash. Wrong guesses are rate-limited per
  network and globally (details in the setup guide). See
  [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql).
- **Live updates**: after each change the client sends a data-free "changed" ping on a Supabase
  Realtime broadcast channel; other open clients refetch. Clients also refetch on focus.
- **One `Repo` interface** (`src/repo/types.ts`) with two implementations: `SupabaseRepo` (RPC)
  and `MockRepo` (localStorage). Validation rules live in `src/domain/validation.ts` and are
  mirrored in the SQL.
- **Accounting** (`src/domain/accounting.ts`) is pure and unit-tested. Workload is measured in
  hours only. Unicorn cards, expected cards and cards not in play (wild cards until activated)
  are excluded. Allowance is separate: a teen or child who owns a paid card earns its weekly
  pay (deck default, or a parent's override stored by `0002_card_pay.sql`); adults aren't paid.

Setting up the real backend and deploying: [`docs/SUPABASE_SETUP.md`](docs/SUPABASE_SETUP.md).

## Security and privacy

- **The family passcode is the only protection.** Anyone who has it can read and change
  everything. "Who are you?" after login is a convenience, not authentication. The passcode
  is kept in the browser's localStorage on each device until someone signs out. Don't store
  anything sensitive in card notes.
- The anon key and project URL are public by design (they ship inside the static site).
- The repository is public, so it contains **no real family names or ages**. The example roster
  is invented, placeholder baselines are keyed by household slot (`p1`, `p2`, `a1`, `t1`, `t2`,
  `m1`, `k1`) rather than by person, and the real family enters itself on the Family page, which
  stores names only in Supabase.

## Chores

Besides the deck there is a **Chores** tab for paid one-off jobs (wash the car, rake leaves,
clean the garage). Kids tap "I did this" each time; each chore has a price per time, and
parents mark balances paid. Anyone can add a chore; only parents edit prices, archive chores
or record payouts. Code lives in `src/chores/`; the database side is
`supabase/migrations/0003_chores.sql` (independent of 0002).

## License

MIT for the code. *Fair Play* and the Fair Play system belong to their author; this project
only links to and credits them.
