# Supabase and GitHub Pages setup

These are one-time steps for whoever runs the family's deployment. Until you do them, the
deployed site runs in demo mode (data stays in each browser).

## 1. Create the Supabase project

1. Sign in at <https://supabase.com> and create a new project on the **Free** plan.
2. Pick a **US region** close to home (for example East US or West US).
3. Save the database password somewhere safe. The app never uses it.

Free-tier projects **pause after about a week with no activity**. If the app suddenly can't
load, open the Supabase dashboard and press **Restore project**. Data is kept.

## 2. Create the schema

1. In the dashboard open **SQL Editor → New query**.
2. Paste the whole of [`supabase/migrations/0001_init.sql`](../supabase/migrations/0001_init.sql)
   and press **Run**. It is safe to run again later.
3. Set the family passcode in a new query. It must be at least 10 characters; a short
   passphrase of three or four unrelated words is easy for kids to type and hard to guess
   (for example `pickle-lantern-orbit`, but make up your own):

   ```sql
   select public.fp_set_passcode('your family passphrase');
   ```

   Run it again any time to change the passcode. Everyone will be asked for the new one.
   If your passcode was set under an older version of this file and is shorter than 10
   characters, set it again now; the minimum is enforced only when a passcode is set.

How it is protected: every table has Row Level Security turned on with no policies, and table
privileges are revoked, so the public anon key cannot read or write tables directly. All
access goes through `fp_*` functions that check the passcode first. **The passcode is the only
protection**: anyone who knows it, plus the public site, can read and change everything.
Each device keeps the passcode (and who you picked) in the browser's localStorage, so treat
a shared or lost device like a lost house key: change the passcode.

Brute-force limits and their trade-offs:

- **Per source:** 10 wrong passcodes from one source in 15 minutes locks that source out until
  the 15 minutes have passed. The source is Cloudflare's `cf-connecting-ip` header (Supabase
  is behind Cloudflare), else `x-real-ip`; IPv6 addresses are grouped by their /64, because
  one home or phone can rotate through a whole /64. Family members behind the same home Wi-Fi
  share one source, so a kid mistyping ten times locks the whole house out for 15 minutes.
  If neither header is present the function falls back to the **last** `X-Forwarded-For`
  entry (earlier entries can be forged by the client), or to `unknown`. Those sources can't
  be trusted to belong to one person, so they get **no** per-source limit, only the global
  cap below. Step 3a checks that your project sends the trusted headers.
- **Global cap:** 200 wrong passcodes from all sources together in 15 minutes locks
  **everyone** out until the window passes. This limits guessing spread across many IP
  addresses, at the cost that an attacker can deliberately lock the family out for a while.
  It can't reveal the passcode; it only makes the app unavailable for 15 minutes.
- Checks are serialized with a database advisory lock, so parallel requests can't slip past
  the limits. With one family's traffic this costs nothing noticeable.
- The real protection is a long passcode: at a few hundred guesses per 15 minutes, a
  random three-word passphrase would take far longer than anyone will try.

## 3. Find the URL and the anon key

In the dashboard open **Project Settings → API** (on newer dashboards: **Project Settings →
Data API** for the URL and **API Keys** for the key):

- **Project URL**, exactly like `https://abcdefghijkl.supabase.co`: `https://`, your project ref,
  `.supabase.co`, and **nothing after it**. The newer dashboard's Data API page shows
  `https://abcdefghijkl.supabase.co/rest/v1/`; drop the `/rest/v1/` part before pasting.
  (The app strips a trailing `/rest/v1` itself, and shows a "Setup problem" screen if the value
  still isn't a bare Project URL.)
- **anon / publishable key**, the public client key (`anon` legacy JWT or `sb_publishable_…`).
  **Never** use the `service_role` / secret key in the app.

The anon key is designed to be public; it ends up inside the static site. Even so, don't
commit it to the repo: it belongs in GitHub variables.

## 3a. Check the lockout sees real client IPs

Do this once, after step 3. It confirms Supabase passes your real IP to the database, which
the per-source lockout relies on.

1. In the SQL editor, create a temporary function:

   ```sql
   create function public.fp_tmp_headers() returns json
   language sql security definer set search_path = '' as
   $$ select current_setting('request.headers', true)::json $$;
   revoke all on function public.fp_tmp_headers() from public;
   grant execute on function public.fp_tmp_headers() to anon;
   ```

2. From a terminal at home (replace the URL and key with yours from step 3):

   ```sh
   curl -s -X POST 'https://YOUR-PROJECT.supabase.co/rest/v1/rpc/fp_tmp_headers' \
     -H "apikey: YOUR_ANON_KEY" \
     -H "Authorization: Bearer YOUR_ANON_KEY" \
     -H 'Content-Type: application/json' -d '{}'
   ```

   (A new `sb_publishable_…` key goes in `apikey` only; drop the `Authorization` line.)

3. In the JSON that comes back, `cf-connecting-ip` (or `x-real-ip`) should be your public IP
   (compare with a "what is my IP" site). If neither header is there, the per-source lockout
   is off and only the global cap applies; the app still works.

4. Remove the function:

   ```sql
   drop function public.fp_tmp_headers();
   ```

## Locked out?

If the family is locked out (for example after an attack tripped the global cap, or someone
mistyped ten times), clear the failed-attempt log in the SQL editor:

```sql
delete from public.auth_attempt;
```

Then reload the app. Saved passcodes are kept while locked, so nobody has to re-enter it.

## 4. Configure GitHub

In the GitHub repo:

1. **Settings → Secrets and variables → Actions → Variables tab → New repository variable**:
   - `VITE_SUPABASE_URL` = the bare Project URL, e.g. `https://abcdefghijkl.supabase.co` (no `/rest/v1`, no trailing slash)
   - `VITE_SUPABASE_ANON_KEY` = the anon / publishable key
2. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main` (or run **Actions → Deploy to GitHub Pages → Run workflow**). The workflow
   lints, typechecks, tests, builds with those variables, and deploys. Pull requests run the
   same checks (`.github/workflows/ci.yml`) without deploying.

The site will be at `https://<github-user>.github.io/fairplayinator/`.

## 5. First run

1. Open the site and enter the passcode.
2. Nobody exists yet, so the app asks you to add yourself. Do that.
3. Open **Family** (under **More** on a phone) and add everyone: name, role, birth year for
   the kids (drives the age hints) and a color.
4. Have everyone open the site on their phone, enter the passcode, and pick their name.

## Later: custom domain (fairplayinator.com)

Documented for later; nothing in the repo does this yet.

1. Add a file `public/CNAME` containing one line, `fairplayinator.com`, and push. (Vite copies
   `public/` into the build, so the CNAME ships with every deploy.)
2. In **Squarespace Domains → fairplayinator.com → DNS → Custom records**, add:
   - `A` records for host `@`: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`,
     `185.199.111.153`
   - `AAAA` records for host `@`: `2606:50c0:8000::153`, `2606:50c0:8001::153`,
     `2606:50c0:8002::153`, `2606:50c0:8003::153`
   - `CNAME` record for host `www` pointing to `crwecker.github.io`
   - Remove any Squarespace default records that conflict with `@` or `www`.
3. In **GitHub → Settings → Pages → Custom domain**, enter `fairplayinator.com`, save, wait for
   the DNS check, then tick **Enforce HTTPS** (the certificate can take up to an hour).
4. Nothing in the app needs changing: it uses relative asset paths and hash routing, so it
   works at the domain root as well as under `/fairplayinator/`. Saved logins are per domain,
   so everyone enters the passcode once more on the new address.

Check GitHub's current list of Pages IP addresses in their docs ("Managing a custom domain for
your GitHub Pages site") before entering them.

## Allowance overrides (migration 0002)

Cards carry a default allowance in the app's deck data. To let parents change amounts per
card, the database needs one more migration:

- **Already ran 0001?** Open **SQL Editor → New query**, paste
  [`supabase/migrations/0002_card_pay.sql`](../supabase/migrations/0002_card_pay.sql) and press
  **Run** once. It is safe to run again.
- **Fresh project?** Run `0001_init.sql`, then `0002_card_pay.sql`, then set the passcode.
- If you ever re-run `0001_init.sql`, run `0002_card_pay.sql` again right after it (0001
  replaces `fp_get_state` with a version that doesn't return allowance overrides).

Until 0002 is run the app still works with the default amounts; the card page's
**Edit allowance** button (shown to parents) then explains that the migration is needed.
Only members with the **parent** role can change an allowance.

## Chores (migration 0003)

The **Chores** tab (paid one-off jobs like washing the car) needs its own tables. Run
[`supabase/migrations/0003_chores.sql`](../supabase/migrations/0003_chores.sql) once in
**SQL Editor → New query**. It is safe to run again: it adds the 18 starter chores only
when the chore list is empty.

- 0003 depends only on `0001_init.sql`. It is independent of `0002_card_pay.sql`, so the
  order between 0002 and 0003 doesn't matter. Fresh project: 0001, then 0002 and 0003 in
  either order.
- Until 0003 is run, the Chores tab says so and the rest of the app works normally.
- Who can do what: anyone in the family can add a chore and log one (for themselves or
  someone else). Only parents can change a chore's name or price, archive it, or mark a
  balance paid. An unpaid entry can be deleted by whoever logged it or a parent; paid
  entries are permanent. Each entry keeps the price at the time it was logged. Prices run
  from $1 to $500. "Mark paid" pays exactly the balance the parent saw; if it changed in the
  meantime the app asks them to check again.
- Removing someone on the Family page keeps their chore history; it shows as "Someone".

## Multi-family (migration 0004)

`supabase/migrations/0004_multi_family.sql` turns the single shared passcode into separate
families: each family signs in with its **family name and passphrase**, sees only its own
data, and anyone can start a new family from the sign-in screen.

1. Make sure `0002_card_pay.sql` and `0003_chores.sql` have been run (0004 refuses to run
   otherwise). Order: 0001, 0002, 0003, then 0004.
2. Deploy the new version of the site first (push to `main` and let the Pages workflow
   finish). The new site still works with the old passcode until step 3; the old site stops
   working after it.
3. In **SQL Editor → New query**, paste `0004_multi_family.sql` and press **Run** once. It runs
   in a transaction, so if anything fails nothing changes. It is safe to run again.
4. Your existing data becomes one family called **Our family**, and its passphrase is your old
   family passcode (the old `app_secret` table is removed once its hash is copied). Rename it to something your family will type (keep it short):

   ```sql
   update public.families set name = 'Your family name' where name = 'Our family';
   ```

5. **Everyone signs in again once**, with the family name and the old passcode as the
   passphrase. Their "who are you?" choice is asked again too.

After 0004:

- **Never re-run 0001, 0002 or 0003**; they now stop with "This database is already
  multi-family". New changes come as new numbered migrations.
- Change a passphrase from the SQL editor (this signs every device out):

  ```sql
  select public.fp_admin_set_family_passphrase('Your family name', 'new passphrase here');
  ```

- **Locked out?** Wrong passphrases are counted per family name. From a network Supabase can
  identify (its `cf-connecting-ip` / `x-real-ip` headers), 10 wrong tries in 15 minutes lock
  that family name **for that network only**. Requests without those headers share one
  bucket per family name: after 50 such failures in 15 minutes they get "locked", but
  identified networks are never locked by them, so nobody can lock your family out from
  elsewhere. There is no lock across all families. Every attempt costs the same bcrypt work.
  To clear a lock early:

  ```sql
  delete from public.auth_attempt where family_key = lower(btrim('Your family name'));
  ```

- New families are rate limited (5 sign-up attempts an hour per network, 50 families created
  an hour overall). A new
  family gets the starter chores and nothing else. The "That family name is taken" message
  necessarily reveals that a name exists; the rate limit keeps that from being used to probe
  names quickly.
- Sessions are random tokens stored only as hashes and last 180 days; signing out deletes the
  session. Each family has its own private realtime channel, which changes whenever the
  passphrase changes (open devices pick up the new one on their next refresh).
- **Delete a family** and everything in it (people, cards, history, chores, sessions). This
  can't be undone:

  ```sql
  delete from public.families where lower(btrim(name)) = lower(btrim('Family name'));
  ```

## Editable CPE (migration 0005)

Families can edit a card's conception, planning and execution on the card page. Run
`supabase/migrations/0005_card_cpe.sql` once in **SQL Editor → New query**, after 0004. It is
safe to run again, and it can be run before or after deploying the new site.

- Until 0005 is run, saving a CPE edit says that the migration is needed. Everything else
  works, including editing the minimum standard, which needs no migration.
- If you ever re-run 0004, run 0005 again right after it (0004 drops and recreates every
  `fp_*` function). Once someone has edited a card's CPE, 0004 refuses to re-run and changes
  nothing.

## Added cards and card details (migration 0006)

Families can add their own cards (**Cards → Add card**) and edit any card's name, suit, tags,
hours and ages (**Edit card** on its page), or copy a card to split it (**Duplicate card**). Run `supabase/migrations/0006_custom_cards.sql` once
in **SQL Editor → New query**, after 0005 (it refuses to run otherwise). It is safe to run again,
and it can be run before or after deploying the new site.

- Until 0006 is run, saving a new card or an edit says that the migration is needed. Everything
  else works.
- Re-running an older migration undoes parts of the later ones, so run every later one again
  after it. Once cards have been added or edited, 0005 refuses to re-run and changes nothing.
