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
Parents can change any card's allowance in the app, and each family can edit a card's
conception, planning, execution and minimum standard to fit how they run it. They can also add
their own cards and edit any card's name, suit, tags (Daily grind, Happy Hand, Expected), hours
and ages.
The family deals cards to owners, agrees a standard for each one, and holds weekly check-ins.
A balance page shows each person's weekly hours from the cards they own, each kid's potential
allowance, and whether everyone has unicorn time.

![Home on desktop](docs/screenshots/home-desktop.png)

## Pages

Home (your hand, allowance, last check-in) · Cards (filter and search) · Card detail (editable CPE
and standard, notes, take / deal / release, in or out of play, history) · Chores (paid one-off
jobs) · Balance (hours per person from current ownership, kids' potential allowance, unicorn
space) · Playbook (the system in our own words) · Check-ins · Family (roster editor) · Login.

Screenshots of each page at 1440×900 and 390×844 are in [`docs/screenshots/`](docs/screenshots/).

## Local development (mock mode)

Requires Node 24.

```sh
npm install
npm run dev        # http://localhost:5173, family "Demo", passphrase "demo passphrase"
```

With `VITE_SUPABASE_URL` unset the app runs in **mock mode**: data lives in this browser's
localStorage, and a banner says so. Sign in to the family `Demo` with the passphrase
`demo passphrase`, or start a new family (it stays in this browser). The demo family is seeded
from `family.example.json` (a made-up household) and the starter chores. To try your own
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
  A family's edits to a card's CPE (migration `0005_card_cpe.sql`) and minimum standard are
  stored in the database and shown instead of the deck's text; "Reset to original" drops them.
  Added cards and changed details (migration `0006_custom_cards.sql`) are stored the same way;
  `src/domain/familyDeck.ts` merges them with the deck.
  Duplicating a card adds one of these, filled in from the original (`src/domain/duplicateCard.ts`).
- **Shared state** is in Supabase (free tier), called from the browser with the public anon key.
  Tables have Row Level Security on with no policies, so the anon key cannot touch them
  directly. Every read and write goes through `SECURITY DEFINER` RPC functions (`fp_*`).
- **Many families, one database** (migration `0004_multi_family.sql`): a family signs in with
  its name and passphrase (checked against a bcrypt hash) and gets an opaque session token;
  every RPC takes that token and only ever touches that family's rows. Anyone can start a new
  family from the sign-in screen (rate limited). Wrong guesses are rate-limited per family
  name and network (details in the setup guide). Before 0004 the app used one shared family
  passcode; it still supports that until 0004 is run.
- **Live updates**: after each change the client sends a data-free "changed" ping on the
  family's own (unguessable) Supabase Realtime broadcast channel; other open clients refetch. Clients also refetch on focus.
- **One `Repo` interface** (`src/repo/types.ts`) with two implementations: `SupabaseRepo` (RPC)
  and `MockRepo` (localStorage). Validation rules live in `src/domain/validation.ts` and are
  mirrored in the SQL.
- **Accounting** (`src/domain/accounting.ts`) is pure and unit-tested. Workload is measured in
  hours only. Unicorn cards, expected cards and cards not in play (wild cards until activated)
  are excluded. Allowance is separate: a teen or child who owns a paid card earns its weekly
  pay (deck default, or a parent's override stored by `0002_card_pay.sql`); adults aren't paid.

Setting up the real backend and deploying: [`docs/SUPABASE_SETUP.md`](docs/SUPABASE_SETUP.md).

## Security and privacy

- **The family passphrase is the only protection.** Anyone who has it (and the family name)
  can read and change that family's data. "Who are you?" after sign-in is a convenience, not
  authentication. Each device keeps a session token (not the passphrase) in localStorage
  until someone signs out; sessions last 180 days. Don't store
  anything sensitive in card notes.
- The anon key and project URL are public by design (they ship inside the static site).
- The repository is public, so it contains **no real family names or ages**. The example roster
  is invented, and the real family enters itself on the Family page, which stores names only in
  Supabase.

## Chores

Besides the deck there is a **Chores** tab for paid one-off jobs (wash the car, rake leaves,
clean the garage). Kids tap "I did this" each time; each chore has a price per time, and
parents mark balances paid. Anyone can add a chore; only parents edit prices, archive chores
or record payouts. Code lives in `src/chores/`; the database side is
`supabase/migrations/0003_chores.sql` (independent of 0002).

## License

MIT for the code. *Fair Play* and the Fair Play system belong to their author; this project
only links to and credits them.
