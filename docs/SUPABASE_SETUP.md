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
3. Set the family passcode in a new query (pick something not trivially guessable; every
   family member will type it):

   ```sql
   select public.fp_set_passcode('your family passcode');
   ```

   Run it again any time to change the passcode. Everyone will be asked for the new one.

How it is protected: every table has Row Level Security turned on with no policies, and table
privileges are revoked, so the public anon key cannot read or write tables directly. All
access goes through `fp_*` functions that check the passcode first. **The passcode is the only
protection**: anyone who knows it, plus the public site, can read and change everything.
Ten wrong passcodes from one network within 15 minutes locks that network out for the rest of
the 15 minutes.

## 3. Find the URL and the anon key

In the dashboard open **Project Settings → API** (on newer dashboards: **Project Settings →
Data API** for the URL and **API Keys** for the key):

- **Project URL**, like `https://abcdefghijkl.supabase.co`
- **anon / publishable key**, the public client key (`anon` legacy JWT or `sb_publishable_…`).
  **Never** use the `service_role` / secret key in the app.

The anon key is designed to be public; it ends up inside the static site. Even so, don't
commit it to the repo: it belongs in GitHub variables.

## 4. Configure GitHub

In the GitHub repo:

1. **Settings → Secrets and variables → Actions → Variables tab → New repository variable**:
   - `VITE_SUPABASE_URL` = the Project URL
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
   the kids (drives the age hints), a color, and a **household slot**:
   `p1`/`p2` parents, `a1` the other adult, `t1`/`t2` older teens, `m1` the younger teen,
   `k1` the youngest. Slots map the built-in placeholder guesses to real people.
4. Open **Baseline** and press **Load placeholder baselines**. Every card gets a guess
   marked PLACEHOLDER. Replace the guesses with what really happens, card by card.
5. Have everyone open the site on their phone, enter the passcode, and pick their name.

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
