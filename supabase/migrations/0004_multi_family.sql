-- =============================================================================
-- Fairplayinator migration 0004: multiple families
-- =============================================================================
--
-- Run ONCE in the Supabase SQL editor, AFTER 0001, 0002 and 0003 (safe to run again).
-- Deploy the new app version first: after this migration the old app can't sign in.
--
-- What it does
--   * Adds public.families (name + bcrypt passphrase hash + a private realtime
--     channel name). The existing data becomes ONE family named 'Our family' whose
--     passphrase is the old family passcode. Rename it with:
--       update public.families set name = 'New name' where name = 'Our family';
--     Delete a family and everything in it (admin, SQL editor):
--       delete from public.families where lower(btrim(name)) = lower(btrim('Name'));
--   * Adds family_id (NOT NULL) to every table and makes keys per family. Every
--     member reference is a composite FK (family_id, member) -> members(family_id, id),
--     so rows can never point at another family's people. Chore logs point at
--     chores and payouts of the same family the same way.
--   * Sign-in is family name + passphrase (fp_family_login), which returns an opaque
--     session token (random, stored only as a sha256 hash, valid 180 days). Every
--     RPC takes p_session first and derives the family ONLY from it.
--   * fp_create_family lets a new family sign up (rate limited); it gets its own
--     starter chores and nothing else.
--   * Per-person card favorites/hidden (card_pref) and card soft delete
--     (card_state.deleted_at/deleted_by) with RPCs.
--   * Replaces every old passcode-based fp_* function; the file ends by asserting
--     that no fp_* function takes p_passcode any more. Baseline RPCs are dropped
--     (the app no longer uses them); the baseline tables stay, scoped per family.
--
-- Lockout: failures are keyed by the attempted family name (lowercased, trimmed)
-- and the client source (cf-connecting-ip, else x-real-ip are trusted; the last
-- x-forwarded-for entry or 'unknown' are not). A trusted source gets 10 failures
-- per family name in 15 minutes. Untrusted sources share one bucket per name: after
-- 50 untrusted failures in 15 minutes, untrusted callers get 'locked' for that name,
-- but trusted callers never do, so nobody can lock a family out from elsewhere.
-- There is no global cap across families. Every attempt does exactly one bcrypt
-- (unknown names too) and returns the same generic error. A source stops adding
-- failure rows past 30 in 15 minutes, so the table can't be flooded.
--
-- Postgres 14 compatible: removing a member nulls their references with a BEFORE
-- DELETE trigger instead of ON DELETE SET NULL (col), which needs Postgres 15.
-- Wrapped in a transaction so a failure leaves the database as it was.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Prerequisites
-- -----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.chore') is null
     or to_regclass('public.chore_log') is null
     or to_regclass('public.chore_payout') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'card_state'
                       and column_name = 'pay_cents') then
    raise exception 'Run 0002_card_pay.sql and 0003_chores.sql first';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1. Drop every existing fp_* function (old passcode API and helpers). They are all
--    recreated below, family-scoped. CASCADE also drops the member trigger, which
--    is recreated too.
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig
      from pg_catalog.pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname like 'fp\_%'
  loop
    execute pg_catalog.format('drop function %s cascade', r.sig);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Families, sessions, rate-limit logs, card preferences
-- -----------------------------------------------------------------------------
create table if not exists public.families (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (char_length(btrim(name)) between 1 and 60),
  passphrase_hash   text not null,
  realtime_channel  text not null unique,
  created_at        timestamptz not null default now()
);
create unique index if not exists families_name_lower_key on public.families (lower(btrim(name)));

create table if not exists public.family_session (
  token_hash  bytea primary key,
  family_id   uuid not null references public.families (id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  last_used   timestamptz not null default now()
);
create index if not exists family_session_family_idx on public.family_session (family_id);

create table if not exists public.family_creation_attempt (
  source  text not null,
  at      timestamptz not null default now()
);
create index if not exists family_creation_attempt_at_idx on public.family_creation_attempt (at);

alter table public.auth_attempt add column if not exists family_key text;
alter table public.auth_attempt add column if not exists trusted boolean not null default false;
create index if not exists auth_attempt_family_key_at_idx on public.auth_attempt (family_key, at);

create table if not exists public.card_pref (
  family_id  uuid not null,
  member_id  uuid not null,
  card_id    text not null check (card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$'),
  kind       text not null check (kind in ('favorite', 'hidden')),
  updated_at timestamptz not null default now(),
  primary key (family_id, member_id, card_id)
);

alter table public.card_state add column if not exists deleted_at timestamptz;
alter table public.card_state add column if not exists deleted_by uuid;

-- -----------------------------------------------------------------------------
-- 3. The existing data becomes one family ('Our family'), keeping the passcode.
-- -----------------------------------------------------------------------------
alter table public.members        add column if not exists family_id uuid;
alter table public.card_state     add column if not exists family_id uuid;
alter table public.baseline_card  add column if not exists family_id uuid;
alter table public.baseline_share add column if not exists family_id uuid;
alter table public.card_event     add column if not exists family_id uuid;
alter table public.check_in       add column if not exists family_id uuid;
alter table public.chore          add column if not exists family_id uuid;
alter table public.chore_log      add column if not exists family_id uuid;
alter table public.chore_payout   add column if not exists family_id uuid;

do $$
declare
  v_hash   text;
  v_family uuid;
begin
  if not exists (select 1 from public.families) then
    if to_regclass('public.app_secret') is not null then
      execute 'select s.passcode_hash from public.app_secret s where s.id' into v_hash;
    end if;
    if v_hash is not null then
      insert into public.families (name, passphrase_hash, realtime_channel)
      values ('Our family', v_hash, 'fp-' || pg_catalog.encode(extensions.gen_random_bytes(16), 'hex'));
    elsif exists (select 1 from public.members) or exists (select 1 from public.card_state)
       or exists (select 1 from public.check_in) or exists (select 1 from public.chore_log) then
      raise exception 'There is family data but no passcode was ever set; run select public.fp_set_passcode(''...'') with 0001 first';
    end if;
  end if;

  select f.id into v_family from public.families f order by f.created_at, f.id limit 1;
  if v_family is null then
    -- Fresh project: 0003's starter chores belong to nobody yet. New families get
    -- their own copy from fp_create_family.
    delete from public.chore c
     where c.family_id is null
       and not exists (select 1 from public.chore_log l where l.chore_id = c.id);
  else
    update public.members        set family_id = v_family where family_id is null;
    update public.card_state     set family_id = v_family where family_id is null;
    update public.baseline_card  set family_id = v_family where family_id is null;
    update public.baseline_share set family_id = v_family where family_id is null;
    update public.card_event     set family_id = v_family where family_id is null;
    update public.check_in       set family_id = v_family where family_id is null;
    update public.chore          set family_id = v_family where family_id is null;
    update public.chore_log      set family_id = v_family where family_id is null;
    update public.chore_payout   set family_id = v_family where family_id is null;
  end if;
end $$;

-- The old passcode hash now lives in families; don't keep a second copy around.
drop table if exists public.app_secret;

alter table public.members        alter column family_id set not null;
alter table public.card_state     alter column family_id set not null;
alter table public.baseline_card  alter column family_id set not null;
alter table public.baseline_share alter column family_id set not null;
alter table public.card_event     alter column family_id set not null;
alter table public.check_in       alter column family_id set not null;
alter table public.chore          alter column family_id set not null;
alter table public.chore_log      alter column family_id set not null;
alter table public.chore_payout   alter column family_id set not null;

-- -----------------------------------------------------------------------------
-- 4. Keys. Drop every foreign key on the family tables (0001-0003 used generated
--    names), swap primary keys / uniques to per-family, then add composite FKs.
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname
      from pg_catalog.pg_constraint c
     where c.contype = 'f'
       and c.conrelid in ('public.members'::regclass, 'public.card_state'::regclass,
                          'public.baseline_card'::regclass, 'public.baseline_share'::regclass,
                          'public.card_event'::regclass, 'public.check_in'::regclass,
                          'public.chore'::regclass, 'public.chore_log'::regclass,
                          'public.chore_payout'::regclass, 'public.card_pref'::regclass)
  loop
    execute pg_catalog.format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $$;

alter table public.members drop constraint if exists members_slot_key;
alter table public.members drop constraint if exists members_family_slot_key;
alter table public.members add constraint members_family_slot_key unique (family_id, slot);
alter table public.members drop constraint if exists members_family_id_key;
alter table public.members add constraint members_family_id_key unique (family_id, id);

alter table public.card_state drop constraint if exists card_state_pkey;
alter table public.card_state add constraint card_state_pkey primary key (family_id, card_id);

alter table public.baseline_share drop constraint if exists baseline_share_pkey;
alter table public.baseline_card drop constraint if exists baseline_card_pkey;
alter table public.baseline_card add constraint baseline_card_pkey primary key (family_id, card_id);
alter table public.baseline_share add constraint baseline_share_pkey primary key (family_id, card_id, member_id);

alter table public.chore drop constraint if exists chore_family_id_key;
alter table public.chore add constraint chore_family_id_key unique (family_id, id);
alter table public.chore_payout drop constraint if exists chore_payout_family_id_key;
alter table public.chore_payout add constraint chore_payout_family_id_key unique (family_id, id);

-- Family ownership.
alter table public.members        add constraint members_family_fkey        foreign key (family_id) references public.families (id) on delete cascade;
alter table public.card_state     add constraint card_state_family_fkey     foreign key (family_id) references public.families (id) on delete cascade;
alter table public.baseline_card  add constraint baseline_card_family_fkey  foreign key (family_id) references public.families (id) on delete cascade;
alter table public.baseline_share add constraint baseline_share_family_fkey foreign key (family_id) references public.families (id) on delete cascade;
alter table public.card_event     add constraint card_event_family_fkey     foreign key (family_id) references public.families (id) on delete cascade;
alter table public.check_in       add constraint check_in_family_fkey       foreign key (family_id) references public.families (id) on delete cascade;
alter table public.chore          add constraint chore_family_fkey          foreign key (family_id) references public.families (id) on delete cascade;
alter table public.chore_log      add constraint chore_log_family_fkey      foreign key (family_id) references public.families (id) on delete cascade;
alter table public.chore_payout   add constraint chore_payout_family_fkey   foreign key (family_id) references public.families (id) on delete cascade;
alter table public.card_pref      add constraint card_pref_family_fkey      foreign key (family_id) references public.families (id) on delete cascade;

-- Member references: same family only. NO ACTION + the members trigger below
-- (nulls these before a member row goes) gives "set null" semantics on Postgres 14.
alter table public.card_state   add constraint card_state_owner_fkey      foreign key (family_id, owner_id)   references public.members (family_id, id);
alter table public.card_state   add constraint card_state_updated_by_fkey foreign key (family_id, updated_by) references public.members (family_id, id);
alter table public.card_state   add constraint card_state_deleted_by_fkey foreign key (family_id, deleted_by) references public.members (family_id, id);
alter table public.card_event   add constraint card_event_from_fkey       foreign key (family_id, from_id)    references public.members (family_id, id);
alter table public.card_event   add constraint card_event_to_fkey         foreign key (family_id, to_id)      references public.members (family_id, id);
alter table public.card_event   add constraint card_event_by_fkey         foreign key (family_id, by_id)      references public.members (family_id, id);
alter table public.check_in     add constraint check_in_created_by_fkey   foreign key (family_id, created_by) references public.members (family_id, id);
alter table public.chore        add constraint chore_created_by_fkey      foreign key (family_id, created_by) references public.members (family_id, id);
alter table public.chore_log    add constraint chore_log_member_fkey      foreign key (family_id, member_id)  references public.members (family_id, id);
alter table public.chore_log    add constraint chore_log_logged_by_fkey   foreign key (family_id, logged_by)  references public.members (family_id, id);
alter table public.chore_payout add constraint chore_payout_member_fkey   foreign key (family_id, member_id)  references public.members (family_id, id);
alter table public.chore_payout add constraint chore_payout_paid_by_fkey  foreign key (family_id, paid_by)    references public.members (family_id, id);
alter table public.chore_log    add constraint chore_log_chore_fkey       foreign key (family_id, chore_id)   references public.chore (family_id, id);
alter table public.chore_log    add constraint chore_log_payout_fkey      foreign key (family_id, payout_id)  references public.chore_payout (family_id, id);
alter table public.baseline_share add constraint baseline_share_card_fkey foreign key (family_id, card_id)   references public.baseline_card (family_id, card_id) on delete cascade;
alter table public.baseline_share add constraint baseline_share_member_fkey foreign key (family_id, member_id) references public.members (family_id, id) on delete cascade;
alter table public.card_pref    add constraint card_pref_member_fkey      foreign key (family_id, member_id)  references public.members (family_id, id) on delete cascade;

create index if not exists members_family_idx    on public.members (family_id);
create index if not exists card_event_family_at_idx on public.card_event (family_id, at desc, id desc);
create index if not exists check_in_family_idx   on public.check_in (family_id);
create index if not exists chore_log_family_created_idx on public.chore_log (family_id, created_at desc);

-- Event kinds: add card soft delete / restore.
alter table public.card_event drop constraint if exists card_event_kind_check;
alter table public.card_event add constraint card_event_kind_check check (kind in (
  'taken', 'released', 'dealt', 'in-play', 'out-of-play', 'msc-updated', 'notes-updated',
  'baseline-updated', 'pay-updated', 'deleted', 'restored'));

-- Lock down the new tables like the old ones.
alter table public.families                enable row level security;
alter table public.family_session          enable row level security;
alter table public.family_creation_attempt enable row level security;
alter table public.card_pref               enable row level security;
revoke all on table public.families, public.family_session, public.family_creation_attempt, public.card_pref
  from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Internal helpers (never executable by anon/authenticated; see grants below)
-- -----------------------------------------------------------------------------

create or replace function public.fp__invalid(p_message text)
returns jsonb
language sql
immutable
security definer
set search_path = ''
as $$
  select jsonb_build_object('ok', false, 'error', 'invalid', 'message', p_message);
$$;

-- Who is calling, for rate limits. Trusted: cf-connecting-ip (Cloudflare) or
-- x-real-ip (Supabase's proxy). Untrusted: the last x-forwarded-for entry, or
-- 'unknown'. IPv6 is grouped by /64.
create or replace function public.fp__client_source(out source text, out trusted boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_headers json;
  v_xff     text[];
begin
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    v_headers := null;
  end;
  trusted := true;
  source := coalesce(
    nullif(pg_catalog.btrim(v_headers ->> 'cf-connecting-ip'), ''),
    nullif(pg_catalog.btrim(v_headers ->> 'x-real-ip'), ''));
  if source is null then
    trusted := false;
    v_xff := pg_catalog.string_to_array(v_headers ->> 'x-forwarded-for', ',');
    if v_xff is not null and pg_catalog.cardinality(v_xff) > 0 then
      source := nullif(pg_catalog.btrim(v_xff[pg_catalog.cardinality(v_xff)]), '');
    end if;
  end if;
  source := coalesce(source, 'unknown');
  if pg_catalog.strpos(source, ':') > 0 then
    begin
      source := pg_catalog.set_masklen(source::inet, 64)::cidr::text;
    exception when others then
      null;
    end;
  end if;
end;
$$;

-- Family for a session token, or null. Cheap (no lock, no bcrypt): tokens are
-- 256-bit random values, so they can't be guessed.
create or replace function public.fp__session(p_session text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash   bytea;
  v_family uuid;
  v_used   timestamptz;
begin
  if p_session is null or char_length(p_session) <> 64 then
    return null;
  end if;
  v_hash := pg_catalog.sha256(pg_catalog.convert_to(p_session, 'UTF8'));
  select s.family_id, s.last_used into v_family, v_used
    from public.family_session s
   where s.token_hash = v_hash and s.expires_at > now();
  if v_family is not null and v_used < now() - interval '1 hour' then
    update public.family_session set last_used = now() where token_hash = v_hash;
  end if;
  return v_family;
end;
$$;

create or replace function public.fp__unauthorized()
returns jsonb
language sql
immutable
security definer
set search_path = ''
as $$
  select jsonb_build_object('ok', false, 'error', 'unauthorized');
$$;

-- Role of a member in this family, or null.
create or replace function public.fp__role(p_family uuid, p_member uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role from public.members m where m.family_id = p_family and m.id = p_member;
$$;

-- p_by_id may be null; if set it must be a member of this family.
create or replace function public.fp__by_error(p_family uuid, p_by_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_by_id is null then null
    when exists (select 1 from public.members m where m.family_id = p_family and m.id = p_by_id) then null
    else 'Unknown member; pick who you are again.'
  end;
$$;

-- Issue a new 180-day session for a family; returns the login payload.
create or replace function public.fp__issue_session(p_family uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
  v_name  text;
  v_chan  text;
begin
  v_token := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.family_session (token_hash, family_id, expires_at)
  values (pg_catalog.sha256(pg_catalog.convert_to(v_token, 'UTF8')), p_family, now() + interval '180 days');
  delete from public.family_session where family_id = p_family and expires_at < now();
  select f.name, f.realtime_channel into v_name, v_chan from public.families f where f.id = p_family;
  return jsonb_build_object('ok', true, 'session', v_token, 'familyId', p_family::text,
                            'familyName', v_name, 'channel', v_chan);
end;
$$;

-- Validation for a chore (mirrors src/chores/validation.ts).
create or replace function public.fp__chore_error(p_name text, p_price_cents integer, p_note text)
returns text
language sql
immutable
security definer
set search_path = ''
as $$
  select case
    when p_name is null or char_length(pg_catalog.btrim(p_name)) not between 1 and 80
      then 'Chore name must be 1 to 80 characters.'
    when p_price_cents is null or p_price_cents < 100 or p_price_cents > 50000
      then 'Price must be between $1 and $500.'
    when p_note is null then 'Text is missing.'
    when char_length(p_note) > 500 then 'Keep the note under 500 characters.'
    else null
  end;
$$;

-- Member fields (mirrors validateMember in src/domain/validation.ts, minus slot
-- uniqueness, which callers check per family).
create or replace function public.fp__member_error(p_name text, p_role text, p_birth_year integer, p_slot text, p_color text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when char_length(pg_catalog.regexp_replace(coalesce(p_name, ''), '^\s+|\s+$', '', 'g')) not between 1 and 40
      then 'Name must be 1 to 40 characters.'
    when p_role is null or p_role not in ('parent', 'adult', 'teen', 'child') then 'Pick a role.'
    when p_birth_year is not null and (p_birth_year < 1900 or p_birth_year > extract(year from now())::integer)
      then 'Birth year looks wrong.'
    when p_slot is not null and p_slot not in ('p1', 'p2', 'a1', 't1', 't2', 'm1', 'k1') then 'Unknown slot.'
    when not coalesce(p_color ~ '^#[0-9a-fA-F]{6}$', false) then 'Color must look like #2563eb.'
    else null
  end;
$$;

-- Starter chores for a family (same list as src/chores/starterChores.ts).
create or replace function public.fp__seed_chores(p_family uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.chore (family_id, name, price_cents, note)
  select p_family, v.name, v.price_cents, v.note
    from (values
      ('Wash the car', 1000, 'Outside: soap, rinse, dry the windows. 10+'),
      ('Vacuum and wipe out the car', 500, 'Floor mats, seats, cup holders, trash out.'),
      ('Rake leaves', 1500, 'Front and back yard, bagged or to the curb.'),
      ('Clean out the garage', 2500, 'Sweep, sort, haul the junk. Ask first what can go. 12+'),
      ('Wash the windows', 800, 'Inside and out on the ground floor.'),
      ('Weed a garden bed', 500, 'One bed, roots and all.'),
      ('Clean out the fridge', 800, 'Toss old food, wipe the shelves and drawers.'),
      ('Wash the dog', 800, 'Bath, towel, brush. 10+'),
      ('Shovel the driveway', 1000, 'Driveway and front walk after a snowfall. 12+'),
      ('Mow the lawn (extra cut)', 1500, 'Only when it is not on someone''s card. 13+'),
      ('Sweep the porch and steps', 300, ''),
      ('Clean the bathroom grout', 1000, 'Scrub brush and grout cleaner. 12+'),
      ('Wipe down the baseboards', 600, 'One floor of the house.'),
      ('Organize the pantry', 700, 'Group like things, check dates, wipe shelves.'),
      ('Clean the grill', 800, 'Grates scrubbed, drip tray emptied. 12+'),
      ('Wash the trash and recycling bins', 600, 'Hose, soap, dry upside down.'),
      ('Pick up sticks and yard debris', 500, 'After a storm or before mowing.'),
      ('Clean out the closet under the stairs', 1200, 'Sort, donate pile, vacuum. Ask first.')
    ) as v(name, price_cents, note);
$$;

-- Removing a member keeps history: null their references (same family) first.
create or replace function public.fp__member_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Deleting a whole family cascades here; everything is going, so there's nothing
  -- to keep (and the family row may already be gone).
  if pg_catalog.pg_trigger_depth() > 1
     or not exists (select 1 from public.families f where f.id = old.family_id) then
    return old;
  end if;
  update public.card_state set owner_id = null, owned_since = null
   where family_id = old.family_id and owner_id = old.id;
  update public.card_state set updated_by = null where family_id = old.family_id and updated_by = old.id;
  update public.card_state set deleted_by = null where family_id = old.family_id and deleted_by = old.id;
  update public.card_event set from_id = null where family_id = old.family_id and from_id = old.id;
  update public.card_event set to_id = null where family_id = old.family_id and to_id = old.id;
  update public.card_event set by_id = null where family_id = old.family_id and by_id = old.id;
  update public.check_in set created_by = null where family_id = old.family_id and created_by = old.id;
  update public.check_in set attendees = pg_catalog.array_remove(attendees, old.id)
   where family_id = old.family_id and old.id = any (attendees);
  update public.chore set created_by = null where family_id = old.family_id and created_by = old.id;
  update public.chore_log set member_id = null where family_id = old.family_id and member_id = old.id;
  update public.chore_log set logged_by = null where family_id = old.family_id and logged_by = old.id;
  update public.chore_payout set member_id = null where family_id = old.family_id and member_id = old.id;
  update public.chore_payout set paid_by = null where family_id = old.family_id and paid_by = old.id;
  return old;
end;
$$;

drop trigger if exists members_before_delete on public.members;
create trigger members_before_delete
  before delete on public.members
  for each row execute function public.fp__member_before_delete();

-- -----------------------------------------------------------------------------
-- 6. Sign-in, sign-up, sessions
-- -----------------------------------------------------------------------------

-- Lets the app detect that this migration has run (and use family sign-in).
create or replace function public.fp_api_version()
returns integer
language sql
immutable
security definer
set search_path = ''
as $$
  select 4;
$$;

create or replace function public.fp_family_login(p_family text, p_passphrase text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key        text;
  v_src        record;
  v_src_fail   integer;
  v_untrusted  integer;
  v_src_rows   integer;
  v_id         uuid;
  v_hash       text;
  v_try        text;
begin
  v_key := lower(pg_catalog.btrim(coalesce(p_family, '')));
  select * into v_src from public.fp__client_source();

  -- One check at a time per family name, so parallel guesses can't slip past the
  -- limits (other families aren't held up).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('fp-login:' || v_key));
  delete from public.auth_attempt where at < now() - interval '1 day';

  select count(*) filter (where a.source = v_src.source),
         count(*) filter (where not a.trusted)
    into v_src_fail, v_untrusted
    from public.auth_attempt a
   where a.family_key = v_key and a.at > now() - interval '15 minutes';
  if (v_src.trusted and v_src_fail >= 10) or (not v_src.trusted and v_untrusted >= 50) then
    return jsonb_build_object('ok', false, 'error', 'locked');
  end if;

  select f.id, f.passphrase_hash into v_id, v_hash
    from public.families f where lower(pg_catalog.btrim(f.name)) = v_key;

  -- Exactly one bcrypt either way, so timing doesn't reveal unknown names.
  v_try := extensions.crypt(coalesce(p_passphrase, ''), coalesce(v_hash, extensions.gen_salt('bf')));
  if v_hash is not null and p_passphrase is not null and v_try = v_hash then
    return public.fp__issue_session(v_id);
  end if;

  -- Record the failure, but stop adding rows for a source that is already flooding.
  select count(*) into v_src_rows
    from public.auth_attempt a
   where a.source = v_src.source and a.at > now() - interval '15 minutes';
  if v_src_rows < 30 then
    insert into public.auth_attempt (source, family_key, trusted) values (v_src.source, v_key, v_src.trusted);
  end if;
  return public.fp__unauthorized();
end;
$$;

create or replace function public.fp_logout(p_session text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_session is not null then
    delete from public.family_session
     where token_hash = pg_catalog.sha256(pg_catalog.convert_to(p_session, 'UTF8'));
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Change the passphrase (needs the old one); signs out every other device.
create or replace function public.fp_set_family_passphrase(p_session text, p_old text, p_new text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_hash   text;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  select f.passphrase_hash into v_hash from public.families f where f.id = v_family;
  if p_old is null or extensions.crypt(p_old, v_hash) <> v_hash then
    return public.fp__invalid('The current passphrase is wrong.');
  end if;
  if p_new is null or char_length(p_new) < 10 then
    return public.fp__invalid('Use at least 10 characters (a short phrase works well).');
  end if;
  update public.families
     set passphrase_hash = extensions.crypt(p_new, extensions.gen_salt('bf')),
         realtime_channel = 'fp-' || pg_catalog.encode(extensions.gen_random_bytes(16), 'hex')
   where id = v_family;
  delete from public.family_session
   where family_id = v_family
     and token_hash <> pg_catalog.sha256(pg_catalog.convert_to(p_session, 'UTF8'));
  return jsonb_build_object('ok', true);
end;
$$;

-- Admin only (SQL editor): reset a family's passphrase and sign everyone out.
create or replace function public.fp_admin_set_family_passphrase(p_family text, p_new text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_new is null or char_length(p_new) < 10 then
    raise exception 'Passphrase must be at least 10 characters.';
  end if;
  select f.id into v_id from public.families f where lower(pg_catalog.btrim(f.name)) = lower(pg_catalog.btrim(p_family));
  if v_id is null then
    raise exception 'No family named %', p_family;
  end if;
  update public.families
     set passphrase_hash = extensions.crypt(p_new, extensions.gen_salt('bf')),
         realtime_channel = 'fp-' || pg_catalog.encode(extensions.gen_random_bytes(16), 'hex')
   where id = v_id;
  delete from public.family_session where family_id = v_id;
end;
$$;

-- Start a new family: name (1-60, unique ignoring case), passphrase (10+), and 1-12
-- first members ({name, role, birthYear, color}) including at least one parent.
-- Rate limited: 5 attempts per hour per source, 50 per hour overall.
create or replace function public.fp_create_family(p_name text, p_passphrase text, p_members jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_src    record;
  v_name   text;
  v_mine   integer;
  v_all    integer;
  v_family uuid;
  v_m      jsonb;
  v_err    text;
  v_year   integer;
begin
  select * into v_src from public.fp__client_source();
  perform pg_catalog.pg_advisory_xact_lock(7239150413);
  delete from public.family_creation_attempt where at < now() - interval '1 day';
  select count(*) into v_mine
    from public.family_creation_attempt a
   where a.source = v_src.source and a.at > now() - interval '1 hour';
  -- The overall cap counts families actually created, so failed attempts from one
  -- place can't block sign-ups for everyone.
  select count(*) into v_all from public.families f where f.created_at > now() - interval '1 hour';
  if v_mine >= 5 or v_all >= 50 then
    return jsonb_build_object('ok', false, 'error', 'locked',
                              'message', 'Too many new families right now. Try again in an hour.');
  end if;
  -- Every attempt counts (including "name taken"), so the name check can't be
  -- used to probe names quickly.
  insert into public.family_creation_attempt (source) values (v_src.source);

  v_name := pg_catalog.btrim(coalesce(p_name, ''));
  if char_length(v_name) not between 1 and 60 then
    return public.fp__invalid('Family name must be 1 to 60 characters.');
  end if;
  if p_passphrase is null or char_length(p_passphrase) < 10 then
    return public.fp__invalid('Use a passphrase of at least 10 characters (a short phrase works well).');
  end if;
  if p_members is null or jsonb_typeof(p_members) <> 'array'
     or jsonb_array_length(p_members) not between 1 and 12 then
    return public.fp__invalid('Add 1 to 12 people.');
  end if;
  for v_m in select * from jsonb_array_elements(p_members) loop
    if jsonb_typeof(v_m) <> 'object' then
      return public.fp__invalid('Each person needs a name and role.');
    end if;
    begin
      v_year := (v_m ->> 'birthYear')::integer;
    exception when others then
      return public.fp__invalid('Birth year looks wrong.');
    end;
    v_err := public.fp__member_error(v_m ->> 'name', v_m ->> 'role', v_year, null, v_m ->> 'color');
    if v_err is not null then
      return public.fp__invalid(v_err);
    end if;
  end loop;
  if not exists (select 1 from jsonb_array_elements(p_members) e where e ->> 'role' = 'parent') then
    return public.fp__invalid('Add at least one parent.');
  end if;
  if exists (select 1 from public.families f where lower(pg_catalog.btrim(f.name)) = lower(v_name)) then
    return public.fp__invalid('That family name is taken.');
  end if;

  insert into public.families (name, passphrase_hash, realtime_channel)
  values (v_name, extensions.crypt(p_passphrase, extensions.gen_salt('bf')),
          'fp-' || pg_catalog.encode(extensions.gen_random_bytes(16), 'hex'))
  returning id into v_family;

  insert into public.members (family_id, name, role, birth_year, color, created_at)
  select v_family,
         pg_catalog.regexp_replace(e.value ->> 'name', '^\s+|\s+$', '', 'g'),
         e.value ->> 'role',
         (e.value ->> 'birthYear')::integer,
         e.value ->> 'color',
         now() + (e.ordinality * interval '1 millisecond')
    from jsonb_array_elements(p_members) with ordinality as e(value, ordinality);

  perform public.fp__seed_chores(v_family);
  return public.fp__issue_session(v_family);
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. State
-- -----------------------------------------------------------------------------

create or replace function public.fp_get_state(p_session text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_state  jsonb;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;

  select jsonb_build_object(
    'family', (select jsonb_build_object('id', f.id::text, 'name', f.name, 'channel', f.realtime_channel)
                 from public.families f where f.id = v_family),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id::text, 'name', m.name, 'role', m.role, 'birthYear', m.birth_year,
               'slot', m.slot, 'color', m.color, 'createdAt', m.created_at)
             order by m.created_at, m.id)
        from public.members m where m.family_id = v_family), '[]'::jsonb),
    'cardStates', coalesce((
      select jsonb_object_agg(cs.card_id, jsonb_build_object(
               'cardId', cs.card_id, 'ownerId', cs.owner_id::text, 'ownedSince', cs.owned_since,
               'inPlay', cs.in_play, 'agreedMsc', cs.agreed_msc, 'notes', cs.notes,
               'payCents', cs.pay_cents, 'deletedAt', cs.deleted_at, 'deletedBy', cs.deleted_by::text,
               'updatedAt', cs.updated_at, 'updatedBy', cs.updated_by::text))
        from public.card_state cs where cs.family_id = v_family), '{}'::jsonb),
    'prefs', coalesce((
      select jsonb_agg(jsonb_build_object('memberId', p.member_id::text, 'cardId', p.card_id, 'kind', p.kind)
             order by p.member_id, p.card_id)
        from public.card_pref p where p.family_id = v_family), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id::text, 'cardId', e.card_id, 'kind', e.kind, 'fromId', e.from_id::text,
               'toId', e.to_id::text, 'byId', e.by_id::text, 'at', e.at)
             order by e.at desc, e.id desc)
        from (select * from public.card_event ce
               where ce.family_id = v_family
               order by ce.at desc, ce.id desc
               limit 500) e), '[]'::jsonb),
    'checkIns', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id::text, 'heldOn', pg_catalog.to_char(c.held_on, 'YYYY-MM-DD'),
               'attendees', to_jsonb(c.attendees::text[]), 'wins', c.wins, 'struggles', c.struggles,
               'redeals', c.redeals, 'notes', c.notes, 'createdBy', c.created_by::text,
               'createdAt', c.created_at)
             order by c.held_on desc, c.created_at desc, c.id desc)
        from public.check_in c where c.family_id = v_family), '[]'::jsonb)
  ) into v_state;

  return jsonb_build_object('ok', true, 'state', v_state);
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Cards
-- -----------------------------------------------------------------------------

create or replace function public.fp_deal_card(p_session text, p_card_id text, p_to_id uuid, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_err    text;
  v_old    uuid;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  if not coalesce(p_card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$', false) then
    return public.fp__invalid('Unknown card id.');
  end if;
  if public.fp__role(v_family, p_to_id) is null then
    return public.fp__invalid('Unknown member.');
  end if;
  v_err := public.fp__by_error(v_family, p_by_id);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;

  select cs.owner_id into v_old from public.card_state cs
   where cs.family_id = v_family and cs.card_id = p_card_id for update;
  if v_old is not distinct from p_to_id then
    return jsonb_build_object('ok', true);
  end if;

  insert into public.card_state (family_id, card_id, owner_id, owned_since, updated_at, updated_by)
  values (v_family, p_card_id, p_to_id, now(), now(), p_by_id)
  on conflict (family_id, card_id) do update
    set owner_id = excluded.owner_id, owned_since = excluded.owned_since,
        updated_at = excluded.updated_at, updated_by = excluded.updated_by;

  insert into public.card_event (family_id, card_id, kind, from_id, to_id, by_id)
  values (v_family, p_card_id,
          case when p_to_id is not distinct from p_by_id then 'taken' else 'dealt' end,
          v_old, p_to_id, p_by_id);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.fp_release_card(p_session text, p_card_id text, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_err    text;
  v_old    uuid;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  if not coalesce(p_card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$', false) then
    return public.fp__invalid('Unknown card id.');
  end if;
  v_err := public.fp__by_error(v_family, p_by_id);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;

  select cs.owner_id into v_old from public.card_state cs
   where cs.family_id = v_family and cs.card_id = p_card_id for update;
  if v_old is null then
    return jsonb_build_object('ok', true);
  end if;
  update public.card_state
     set owner_id = null, owned_since = null, updated_at = now(), updated_by = p_by_id
   where family_id = v_family and card_id = p_card_id;
  insert into public.card_event (family_id, card_id, kind, from_id, by_id)
  values (v_family, p_card_id, 'released', v_old, p_by_id);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.fp_set_in_play(p_session text, p_card_id text, p_in_play boolean, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_err    text;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  if not coalesce(p_card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$', false) then
    return public.fp__invalid('Unknown card id.');
  end if;
  if p_in_play is null then
    return public.fp__invalid('Say whether the card is in play.');
  end if;
  v_err := public.fp__by_error(v_family, p_by_id);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;
  insert into public.card_state (family_id, card_id, in_play, updated_at, updated_by)
  values (v_family, p_card_id, p_in_play, now(), p_by_id)
  on conflict (family_id, card_id) do update
    set in_play = excluded.in_play, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  insert into public.card_event (family_id, card_id, kind, by_id)
  values (v_family, p_card_id, case when p_in_play then 'in-play' else 'out-of-play' end, p_by_id);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.fp_update_msc(p_session text, p_card_id text, p_text text, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_err    text;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  if not coalesce(p_card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$', false) then
    return public.fp__invalid('Unknown card id.');
  end if;
  if p_text is null then
    return public.fp__invalid('Text is missing.');
  end if;
  if char_length(p_text) > 4000 then
    return public.fp__invalid('Keep it under 4000 characters.');
  end if;
  v_err := public.fp__by_error(v_family, p_by_id);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;
  insert into public.card_state (family_id, card_id, agreed_msc, updated_at, updated_by)
  values (v_family, p_card_id, p_text, now(), p_by_id)
  on conflict (family_id, card_id) do update
    set agreed_msc = excluded.agreed_msc, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  insert into public.card_event (family_id, card_id, kind, by_id) values (v_family, p_card_id, 'msc-updated', p_by_id);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.fp_update_notes(p_session text, p_card_id text, p_text text, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_err    text;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  if not coalesce(p_card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$', false) then
    return public.fp__invalid('Unknown card id.');
  end if;
  if p_text is null then
    return public.fp__invalid('Text is missing.');
  end if;
  if char_length(p_text) > 4000 then
    return public.fp__invalid('Keep it under 4000 characters.');
  end if;
  v_err := public.fp__by_error(v_family, p_by_id);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;
  insert into public.card_state (family_id, card_id, notes, updated_at, updated_by)
  values (v_family, p_card_id, p_text, now(), p_by_id)
  on conflict (family_id, card_id) do update
    set notes = excluded.notes, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  insert into public.card_event (family_id, card_id, kind, by_id) values (v_family, p_card_id, 'notes-updated', p_by_id);
  return jsonb_build_object('ok', true);
end;
$$;

-- Parents only. p_cents null = deck default, 0 = unpaid, else weekly cents.
create or replace function public.fp_set_card_pay(p_session text, p_card_id text, p_cents integer, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_role   text;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  if not coalesce(p_card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$', false) then
    return public.fp__invalid('Unknown card id.');
  end if;
  if p_cents is not null and (p_cents < 0 or p_cents > 100000) then
    return public.fp__invalid('Pay must be between $0 and $1,000 a week.');
  end if;
  if p_by_id is null then
    return public.fp__invalid('Only a parent can change allowances.');
  end if;
  v_role := public.fp__role(v_family, p_by_id);
  if v_role is null then
    return public.fp__invalid('Unknown member.');
  end if;
  if v_role <> 'parent' then
    return public.fp__invalid('Only a parent can change allowances.');
  end if;
  insert into public.card_state (family_id, card_id, pay_cents, updated_at, updated_by)
  values (v_family, p_card_id, p_cents, now(), p_by_id)
  on conflict (family_id, card_id) do update
    set pay_cents = excluded.pay_cents, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  insert into public.card_event (family_id, card_id, kind, by_id) values (v_family, p_card_id, 'pay-updated', p_by_id);
  return jsonb_build_object('ok', true);
end;
$$;

-- Per-person favorite / hidden; p_kind null clears it. Anyone may set prefs for
-- anyone in their family (the app only offers it for yourself).
create or replace function public.fp_set_card_pref(p_session text, p_member_id uuid, p_card_id text, p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  if not coalesce(p_card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$', false) then
    return public.fp__invalid('Unknown card id.');
  end if;
  if public.fp__role(v_family, p_member_id) is null then
    return public.fp__invalid('Unknown member.');
  end if;
  if p_kind is null then
    delete from public.card_pref where family_id = v_family and member_id = p_member_id and card_id = p_card_id;
  elsif p_kind in ('favorite', 'hidden') then
    insert into public.card_pref (family_id, member_id, card_id, kind)
    values (v_family, p_member_id, p_card_id, p_kind)
    on conflict (family_id, member_id, card_id) do update set kind = excluded.kind, updated_at = now();
  else
    return public.fp__invalid('Pick favorite or hidden.');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Soft delete / restore a card for this family. The owner is kept, so restoring
-- brings everything back; the app hides deleted cards.
create or replace function public.fp_delete_card(p_session text, p_card_id text, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_err    text;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  if not coalesce(p_card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$', false) then
    return public.fp__invalid('Unknown card id.');
  end if;
  if p_by_id is null then
    return public.fp__invalid('Pick who you are first.');
  end if;
  v_err := public.fp__by_error(v_family, p_by_id);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;
  insert into public.card_state (family_id, card_id, deleted_at, deleted_by, updated_at, updated_by)
  values (v_family, p_card_id, now(), p_by_id, now(), p_by_id)
  on conflict (family_id, card_id) do update
    set deleted_at = excluded.deleted_at, deleted_by = excluded.deleted_by,
        updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  insert into public.card_event (family_id, card_id, kind, by_id) values (v_family, p_card_id, 'deleted', p_by_id);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.fp_restore_card(p_session text, p_card_id text, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_err    text;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  if not coalesce(p_card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$', false) then
    return public.fp__invalid('Unknown card id.');
  end if;
  v_err := public.fp__by_error(v_family, p_by_id);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;
  update public.card_state set deleted_at = null, deleted_by = null, updated_at = now(), updated_by = p_by_id
   where family_id = v_family and card_id = p_card_id and deleted_at is not null;
  if not found then
    return jsonb_build_object('ok', true);
  end if;
  insert into public.card_event (family_id, card_id, kind, by_id) values (v_family, p_card_id, 'restored', p_by_id);
  return jsonb_build_object('ok', true);
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. Members and check-ins
-- -----------------------------------------------------------------------------

create or replace function public.fp_upsert_member(
  p_session text, p_id uuid, p_name text, p_role text, p_birth_year integer,
  p_slot text, p_color text, p_by_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_err    text;
  v_id     uuid;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  v_err := public.fp__by_error(v_family, p_by_id);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;
  if p_id is not null and public.fp__role(v_family, p_id) is null then
    return public.fp__invalid('Unknown member.');
  end if;
  v_err := public.fp__member_error(p_name, p_role, p_birth_year, p_slot, p_color);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;
  if p_slot is not null and exists (select 1 from public.members m
       where m.family_id = v_family and m.slot = p_slot and m.id is distinct from p_id) then
    return public.fp__invalid(pg_catalog.format('Slot %s is already taken by someone else.', p_slot));
  end if;

  if p_id is null then
    insert into public.members (family_id, name, role, birth_year, slot, color)
    values (v_family, pg_catalog.regexp_replace(p_name, '^\s+|\s+$', '', 'g'), p_role, p_birth_year, p_slot, p_color)
    returning id into v_id;
  else
    update public.members
       set name = pg_catalog.regexp_replace(p_name, '^\s+|\s+$', '', 'g'), role = p_role,
           birth_year = p_birth_year, slot = p_slot, color = p_color
     where family_id = v_family and id = p_id
    returning id into v_id;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id::text);
end;
$$;

-- Releases their cards (logged); the members trigger keeps all other history.
create or replace function public.fp_delete_member(p_session text, p_member_id uuid, p_by_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_by     uuid;
  v_err    text;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  if public.fp__role(v_family, p_member_id) is null then
    return public.fp__invalid('Unknown member.');
  end if;
  v_by := case when p_by_id = p_member_id then null else p_by_id end;
  v_err := public.fp__by_error(v_family, v_by);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;

  insert into public.card_event (family_id, card_id, kind, from_id, by_id)
  select v_family, cs.card_id, 'released', p_member_id, v_by
    from public.card_state cs
   where cs.family_id = v_family and cs.owner_id = p_member_id
   order by cs.card_id;
  update public.card_state
     set owner_id = null, owned_since = null, updated_at = now(), updated_by = v_by
   where family_id = v_family and owner_id = p_member_id;
  -- Legacy baselines: cards they had a share in go back to "placeholder".
  update public.baseline_card bc set is_placeholder = true, updated_at = now()
   where bc.family_id = v_family
     and exists (select 1 from public.baseline_share bs
                  where bs.family_id = v_family and bs.card_id = bc.card_id and bs.member_id = p_member_id);
  delete from public.members where family_id = v_family and id = p_member_id;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.fp_add_check_in(
  p_session text, p_held_on date, p_attendees uuid[],
  p_wins text, p_struggles text, p_redeals text, p_notes text, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_err    text;
  v_id     uuid;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  if p_held_on is null then
    return public.fp__invalid('Pick a date.');
  end if;
  if exists (select 1 from unnest(coalesce(p_attendees, '{}'::uuid[])) as a(id)
              where a.id is null or public.fp__role(v_family, a.id) is null) then
    return public.fp__invalid('An attendee is not in the family.');
  end if;
  if p_wins is null or p_struggles is null or p_redeals is null or p_notes is null then
    return public.fp__invalid('Text is missing.');
  end if;
  if greatest(char_length(p_wins), char_length(p_struggles), char_length(p_redeals), char_length(p_notes)) > 4000 then
    return public.fp__invalid('Keep it under 4000 characters.');
  end if;
  v_err := public.fp__by_error(v_family, p_by_id);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;
  insert into public.check_in (family_id, held_on, attendees, wins, struggles, redeals, notes, created_by)
  values (v_family, p_held_on, coalesce(p_attendees, '{}'::uuid[]), p_wins, p_struggles, p_redeals, p_notes, p_by_id)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id::text);
end;
$$;

-- -----------------------------------------------------------------------------
-- 10. Chores (same behaviour as 0003, family-scoped)
-- -----------------------------------------------------------------------------

create or replace function public.fp_get_chores(p_session text, p_week_start date default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_start  date;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  v_start := coalesce(p_week_start, pg_catalog.date_trunc('week', now())::date);

  return jsonb_build_object('ok', true, 'state', jsonb_build_object(
    'chores', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id::text, 'name', c.name, 'priceCents', c.price_cents, 'note', c.note,
               'archived', c.archived, 'createdBy', c.created_by::text, 'createdAt', c.created_at)
             order by c.archived, c.price_cents desc, c.name)
        from public.chore c where c.family_id = v_family), '[]'::jsonb),
    'logs', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', l.id::text, 'choreId', l.chore_id::text, 'memberId', l.member_id::text,
               'doneOn', pg_catalog.to_char(l.done_on, 'YYYY-MM-DD'), 'priceCents', l.price_cents,
               'note', l.note, 'loggedBy', l.logged_by::text, 'createdAt', l.created_at,
               'payoutId', l.payout_id::text)
             order by l.created_at desc, l.id desc)
        from (select * from public.chore_log cl
               where cl.family_id = v_family
               order by cl.created_at desc, cl.id desc
               limit 1000) l), '[]'::jsonb),
    'payouts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id::text, 'memberId', p.member_id::text, 'amountCents', p.amount_cents,
               'paidBy', p.paid_by::text, 'paidAt', p.paid_at, 'note', p.note)
             order by p.paid_at desc, p.id desc)
        from public.chore_payout p where p.family_id = v_family), '[]'::jsonb),
    'totals', coalesce((
      select jsonb_agg(jsonb_build_object(
               'memberId', m.id::text,
               'thisWeekCents', coalesce(lt.this_week, 0),
               'unpaidCents', coalesce(lt.unpaid, 0),
               'unpaidCount', coalesce(lt.unpaid_count, 0),
               'logCount', coalesce(lt.log_count, 0),
               'paidCents', coalesce(pt.paid, 0))
             order by m.created_at, m.id)
        from public.members m
        left join (
          select l.member_id,
                 sum(l.price_cents) filter (where l.done_on between v_start and v_start + 6) as this_week,
                 sum(l.price_cents) filter (where l.payout_id is null) as unpaid,
                 count(*) filter (where l.payout_id is null) as unpaid_count,
                 count(*) as log_count
            from public.chore_log l
           where l.family_id = v_family
           group by l.member_id) lt on lt.member_id = m.id
        left join (
          select p.member_id, sum(p.amount_cents) as paid
            from public.chore_payout p
           where p.family_id = v_family
           group by p.member_id) pt on pt.member_id = m.id
       where m.family_id = v_family), '[]'::jsonb)
  ));
end;
$$;

create or replace function public.fp_add_chore(p_session text, p_name text, p_price_cents integer, p_note text, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_err    text;
  v_id     uuid;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  if public.fp__role(v_family, p_by_id) is null then
    return public.fp__invalid('Unknown member; pick who you are again.');
  end if;
  v_err := public.fp__chore_error(p_name, p_price_cents, p_note);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;
  insert into public.chore (family_id, name, price_cents, note, created_by)
  values (v_family, pg_catalog.btrim(p_name), p_price_cents, pg_catalog.btrim(p_note), p_by_id)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id::text);
end;
$$;

create or replace function public.fp_update_chore(
  p_session text, p_id uuid, p_name text, p_price_cents integer, p_note text, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_role   text;
  v_err    text;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  v_role := public.fp__role(v_family, p_by_id);
  if v_role is null then
    return public.fp__invalid('Unknown member; pick who you are again.');
  end if;
  if v_role <> 'parent' then
    return public.fp__invalid('Only a parent can do that.');
  end if;
  v_err := public.fp__chore_error(p_name, p_price_cents, p_note);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;
  update public.chore
     set name = pg_catalog.btrim(p_name), price_cents = p_price_cents, note = pg_catalog.btrim(p_note)
   where family_id = v_family and id = p_id;
  if not found then
    return public.fp__invalid('Unknown chore.');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.fp_set_chore_archived(p_session text, p_id uuid, p_archived boolean, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_role   text;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  v_role := public.fp__role(v_family, p_by_id);
  if v_role is null then
    return public.fp__invalid('Unknown member; pick who you are again.');
  end if;
  if v_role <> 'parent' then
    return public.fp__invalid('Only a parent can do that.');
  end if;
  if p_archived is null then
    return public.fp__invalid('Say whether to archive it.');
  end if;
  update public.chore set archived = p_archived where family_id = v_family and id = p_id;
  if not found then
    return public.fp__invalid('Unknown chore.');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.fp_log_chore(
  p_session text, p_chore_id uuid, p_member_id uuid, p_done_on date, p_note text, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family   uuid;
  v_price    integer;
  v_archived boolean;
  v_id       uuid;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  if public.fp__role(v_family, p_by_id) is null then
    return public.fp__invalid('Unknown member; pick who you are again.');
  end if;
  if public.fp__role(v_family, p_member_id) is null then
    return public.fp__invalid('Unknown member.');
  end if;
  if p_done_on is null then
    return public.fp__invalid('Pick a date.');
  end if;
  if p_note is null then
    return public.fp__invalid('Text is missing.');
  end if;
  if char_length(p_note) > 500 then
    return public.fp__invalid('Keep the note under 500 characters.');
  end if;
  select c.price_cents, c.archived into v_price, v_archived
    from public.chore c where c.family_id = v_family and c.id = p_chore_id;
  if v_price is null then
    return public.fp__invalid('Unknown chore.');
  end if;
  if v_archived then
    return public.fp__invalid('That chore is archived.');
  end if;
  insert into public.chore_log (family_id, chore_id, member_id, done_on, price_cents, note, logged_by)
  values (v_family, p_chore_id, p_member_id, p_done_on, v_price, pg_catalog.btrim(p_note), p_by_id)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id::text);
end;
$$;

create or replace function public.fp_delete_chore_log(p_session text, p_log_id uuid, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_role   text;
  v_logger uuid;
  v_payout uuid;
  v_found  boolean;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  v_role := public.fp__role(v_family, p_by_id);
  if v_role is null then
    return public.fp__invalid('Unknown member; pick who you are again.');
  end if;
  select true, l.logged_by, l.payout_id into v_found, v_logger, v_payout
    from public.chore_log l where l.family_id = v_family and l.id = p_log_id for update;
  if v_found is null then
    return public.fp__invalid('That entry is already gone.');
  end if;
  if v_payout is not null then
    return public.fp__invalid('Paid entries can''t be deleted.');
  end if;
  if v_role <> 'parent' and v_logger is distinct from p_by_id then
    return public.fp__invalid('Only the person who logged it or a parent can delete it.');
  end if;
  delete from public.chore_log where family_id = v_family and id = p_log_id;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.fp_mark_chores_paid(
  p_session text, p_member_id uuid, p_expected_cents integer, p_note text, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_role   text;
  v_ids    uuid[];
  v_amount integer;
  v_id     uuid;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  v_role := public.fp__role(v_family, p_by_id);
  if v_role is null then
    return public.fp__invalid('Unknown member; pick who you are again.');
  end if;
  if v_role <> 'parent' then
    return public.fp__invalid('Only a parent can do that.');
  end if;
  if public.fp__role(v_family, p_member_id) is null then
    return public.fp__invalid('Unknown member.');
  end if;
  if p_note is null or char_length(p_note) > 500 then
    return public.fp__invalid('Keep the note under 500 characters.');
  end if;
  select coalesce(pg_catalog.array_agg(x.id), '{}'), coalesce(sum(x.price_cents), 0)::integer
    into v_ids, v_amount
    from (select l.id, l.price_cents from public.chore_log l
           where l.family_id = v_family and l.member_id = p_member_id and l.payout_id is null
           for update) x;
  if v_amount <= 0 then
    return public.fp__invalid('Nothing to pay.');
  end if;
  if p_expected_cents is null or v_amount <> p_expected_cents then
    return public.fp__invalid('Balance changed, check again.');
  end if;
  insert into public.chore_payout (family_id, member_id, amount_cents, paid_by, note)
  values (v_family, p_member_id, v_amount, p_by_id, pg_catalog.btrim(p_note))
  returning id into v_id;
  update public.chore_log set payout_id = v_id where family_id = v_family and id = any (v_ids);
  return jsonb_build_object('ok', true, 'id', v_id::text, 'amountCents', v_amount);
end;
$$;

-- -----------------------------------------------------------------------------
-- 11. Grants. Supabase grants EXECUTE on new functions to anon/authenticated by
--     default, so revoke everything first, then grant the client RPCs only.
--     Internal helpers (fp__*) and admin functions (fp_admin_*) stay private.
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig, p.proname
      from pg_catalog.pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname like 'fp\_%'
  loop
    execute pg_catalog.format('revoke all on function %s from public, anon, authenticated', r.sig);
    if r.proname not like 'fp\_\_%' and r.proname not like 'fp\_admin\_%' then
      execute pg_catalog.format('grant execute on function %s to anon, authenticated', r.sig);
    end if;
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 12. Assertion: nothing takes the old passcode any more.
-- -----------------------------------------------------------------------------
do $$
declare
  v_bad text;
begin
  select pg_catalog.string_agg(p.oid::regprocedure::text, ', ') into v_bad
    from pg_catalog.pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname like 'fp\_%'
     and 'p_passcode' = any (coalesce(p.proargnames, '{}'));
  if v_bad is not null then
    raise exception 'Old passcode functions remain: %', v_bad;
  end if;
end $$;

commit;
