-- =============================================================================
-- Fairplayinator migration 0003: one-off paid chores
-- =============================================================================
--
-- Run once in the Supabase SQL editor after 0001_init.sql (safe to run again).
-- Depends ONLY on 0001 (uses its members table and fp__check_passcode); it is
-- independent of 0002, so 0002 and 0003 can run in either order.
--
-- One-off jobs outside the Fair Play deck (wash the car, rake leaves...). Kids log
-- each time they do one at the chore's current price; parents mark balances paid.
-- Removing a family member keeps their chore history (member ids become null).
-- Permissions: anyone in the family can add a chore or log one (for anyone);
-- only parents edit/archive chores or record payouts; an unpaid log can be deleted
-- by whoever logged it or a parent; paid logs are permanent.
--
-- Same security model as 0001: RLS on with no policies and no table privileges for
-- anon/authenticated; all access through SECURITY DEFINER fp_* functions that check
-- the family passcode (and lockout) first and RETURN errors as jsonb:
--   {"ok":false,"error":"unauthorized"|"locked"}, {"ok":false,"error":"invalid","message":...}
-- Validation mirrors src/chores/validation.ts. The read RPC is fp_get_chores, kept
-- separate from fp_get_state so this file never conflicts with 0002.
-- =============================================================================

-- One transaction: if the guard below (or anything else) fails, nothing is applied,
-- even in a psql session without ON_ERROR_STOP.
begin;

-- Guard: after 0004 (multi-family) this file must never run again; it would recreate
-- the old single-family passcode functions.
do $$
begin
  if to_regclass('public.families') is not null then
    raise exception 'This database is already multi-family (0004); do not re-run 0001-0003';
  end if;
end $$;

create table if not exists public.chore (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 1 and 80),
  price_cents  integer not null,
  note         text not null default '' check (char_length(note) <= 500),
  archived     boolean not null default false,
  created_by   uuid references public.members (id) on delete set null,
  created_at   timestamptz not null default now()
);

create table if not exists public.chore_payout (
  id            uuid primary key default gen_random_uuid(),
  member_id     uuid references public.members (id) on delete set null,
  amount_cents  integer not null check (amount_cents > 0),
  paid_by       uuid references public.members (id) on delete set null,
  paid_at       timestamptz not null default now(),
  note          text not null default '' check (char_length(note) <= 500)
);

create table if not exists public.chore_log (
  id           uuid primary key default gen_random_uuid(),
  chore_id     uuid not null references public.chore (id),
  member_id    uuid references public.members (id) on delete set null,
  done_on      date not null,
  price_cents  integer not null check (price_cents between 0 and 50000),
  note         text not null default '' check (char_length(note) <= 500),
  logged_by    uuid references public.members (id) on delete set null,
  created_at   timestamptz not null default now(),
  payout_id    uuid references public.chore_payout (id) on delete set null
);
-- Chore prices: $1..$500. (Added separately so re-running over an older version of this
-- file, which allowed $0, switches the rule; NOT VALID leaves any old rows alone.)
alter table public.chore drop constraint if exists chore_price_cents_check;
alter table public.chore add constraint chore_price_cents_check
  check (price_cents between 100 and 50000) not valid;

-- Removing a family member keeps their chore history (shown as "Someone"). An older
-- version of this file used NOT NULL + ON DELETE CASCADE; switch those idempotently.
alter table public.chore_log    alter column member_id drop not null;
alter table public.chore_payout alter column member_id drop not null;
alter table public.chore_log    drop constraint if exists chore_log_member_id_fkey;
alter table public.chore_log    add constraint chore_log_member_id_fkey
  foreign key (member_id) references public.members (id) on delete set null;
alter table public.chore_payout drop constraint if exists chore_payout_member_id_fkey;
alter table public.chore_payout add constraint chore_payout_member_id_fkey
  foreign key (member_id) references public.members (id) on delete set null;

create index if not exists chore_log_member_unpaid_idx on public.chore_log (member_id) where payout_id is null;
create index if not exists chore_log_created_idx on public.chore_log (created_at desc);

alter table public.chore        enable row level security;
alter table public.chore_payout enable row level security;
alter table public.chore_log    enable row level security;

revoke all on table public.chore, public.chore_payout, public.chore_log from public, anon, authenticated;

-- Starter chores, only into an empty table (re-running never duplicates them).
insert into public.chore (name, price_cents, note)
select v.name, v.price_cents, v.note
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
  ) as v(name, price_cents, note)
 where not exists (select 1 from public.chore);

-- -----------------------------------------------------------------------------
-- Internal helpers
-- -----------------------------------------------------------------------------

-- Role of the acting member, or null if p_by_id is null/unknown.
create or replace function public.fp__chore_role(p_by_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role from public.members m where m.id = p_by_id;
$$;

-- Validation message for a chore, or null when valid (mirrors validateChore).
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

-- -----------------------------------------------------------------------------
-- Read
-- -----------------------------------------------------------------------------

-- p_week_start: the client's local Monday, for thisWeekCents (defaults to this ISO week
-- in the database's time zone). Totals cover ALL logs, not just the 1000 returned.
-- (Older versions of this file had fp_get_chores(text); drop it so there's one signature.)
drop function if exists public.fp_get_chores(text);
create or replace function public.fp_get_chores(p_passcode text, p_week_start date default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth  text;
  v_start date;
begin
  v_auth := public.fp__check_passcode(p_passcode);
  if v_auth <> 'ok' then
    return jsonb_build_object('ok', false, 'error', v_auth);
  end if;
  v_start := coalesce(p_week_start, pg_catalog.date_trunc('week', now())::date);

  return jsonb_build_object('ok', true, 'state', jsonb_build_object(
    'chores', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id::text, 'name', c.name, 'priceCents', c.price_cents, 'note', c.note,
               'archived', c.archived, 'createdBy', c.created_by::text, 'createdAt', c.created_at)
             order by c.archived, c.price_cents desc, c.name)
        from public.chore c), '[]'::jsonb),
    'logs', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', l.id::text, 'choreId', l.chore_id::text, 'memberId', l.member_id::text,
               'doneOn', pg_catalog.to_char(l.done_on, 'YYYY-MM-DD'), 'priceCents', l.price_cents,
               'note', l.note, 'loggedBy', l.logged_by::text, 'createdAt', l.created_at,
               'payoutId', l.payout_id::text)
             order by l.created_at desc, l.id desc)
        from (select * from public.chore_log order by created_at desc, id desc limit 1000) l), '[]'::jsonb),
    'payouts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id::text, 'memberId', p.member_id::text, 'amountCents', p.amount_cents,
               'paidBy', p.paid_by::text, 'paidAt', p.paid_at, 'note', p.note)
             order by p.paid_at desc, p.id desc)
        from public.chore_payout p), '[]'::jsonb),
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
           group by l.member_id) lt on lt.member_id = m.id
        left join (
          select p.member_id, sum(p.amount_cents) as paid
            from public.chore_payout p
           group by p.member_id) pt on pt.member_id = m.id), '[]'::jsonb)
  ));
end;
$$;

-- -----------------------------------------------------------------------------
-- Chores: add (anyone), update / archive (parents)
-- -----------------------------------------------------------------------------

create or replace function public.fp_add_chore(
  p_passcode text, p_name text, p_price_cents integer, p_note text, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth text;
  v_err  text;
  v_id   uuid;
begin
  v_auth := public.fp__check_passcode(p_passcode);
  if v_auth <> 'ok' then
    return jsonb_build_object('ok', false, 'error', v_auth);
  end if;
  if public.fp__chore_role(p_by_id) is null then
    return public.fp__invalid('Unknown member; pick who you are again.');
  end if;
  v_err := public.fp__chore_error(p_name, p_price_cents, p_note);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;

  insert into public.chore (name, price_cents, note, created_by)
  values (pg_catalog.btrim(p_name), p_price_cents, pg_catalog.btrim(p_note), p_by_id)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id::text);
end;
$$;

create or replace function public.fp_update_chore(
  p_passcode text, p_id uuid, p_name text, p_price_cents integer, p_note text, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth text;
  v_role text;
  v_err  text;
begin
  v_auth := public.fp__check_passcode(p_passcode);
  if v_auth <> 'ok' then
    return jsonb_build_object('ok', false, 'error', v_auth);
  end if;
  v_role := public.fp__chore_role(p_by_id);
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
   where id = p_id;
  if not found then
    return public.fp__invalid('Unknown chore.');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.fp_set_chore_archived(
  p_passcode text, p_id uuid, p_archived boolean, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth text;
  v_role text;
begin
  v_auth := public.fp__check_passcode(p_passcode);
  if v_auth <> 'ok' then
    return jsonb_build_object('ok', false, 'error', v_auth);
  end if;
  v_role := public.fp__chore_role(p_by_id);
  if v_role is null then
    return public.fp__invalid('Unknown member; pick who you are again.');
  end if;
  if v_role <> 'parent' then
    return public.fp__invalid('Only a parent can do that.');
  end if;
  if p_archived is null then
    return public.fp__invalid('Say whether to archive it.');
  end if;

  update public.chore set archived = p_archived where id = p_id;
  if not found then
    return public.fp__invalid('Unknown chore.');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- -----------------------------------------------------------------------------
-- Logs: log (anyone, for anyone), delete (logger or parent; unpaid only)
-- -----------------------------------------------------------------------------

create or replace function public.fp_log_chore(
  p_passcode text, p_chore_id uuid, p_member_id uuid, p_done_on date, p_note text, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth     text;
  v_price    integer;
  v_archived boolean;
  v_id       uuid;
begin
  v_auth := public.fp__check_passcode(p_passcode);
  if v_auth <> 'ok' then
    return jsonb_build_object('ok', false, 'error', v_auth);
  end if;
  if public.fp__chore_role(p_by_id) is null then
    return public.fp__invalid('Unknown member; pick who you are again.');
  end if;
  if p_member_id is null or not exists (select 1 from public.members m where m.id = p_member_id) then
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
  select c.price_cents, c.archived into v_price, v_archived from public.chore c where c.id = p_chore_id;
  if v_price is null then
    return public.fp__invalid('Unknown chore.');
  end if;
  if v_archived then
    return public.fp__invalid('That chore is archived.');
  end if;

  insert into public.chore_log (chore_id, member_id, done_on, price_cents, note, logged_by)
  values (p_chore_id, p_member_id, p_done_on, v_price, pg_catalog.btrim(p_note), p_by_id)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id::text);
end;
$$;

create or replace function public.fp_delete_chore_log(p_passcode text, p_log_id uuid, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth   text;
  v_role   text;
  v_logger uuid;
  v_payout uuid;
  v_found  boolean;
begin
  v_auth := public.fp__check_passcode(p_passcode);
  if v_auth <> 'ok' then
    return jsonb_build_object('ok', false, 'error', v_auth);
  end if;
  v_role := public.fp__chore_role(p_by_id);
  if v_role is null then
    return public.fp__invalid('Unknown member; pick who you are again.');
  end if;

  select true, l.logged_by, l.payout_id into v_found, v_logger, v_payout
    from public.chore_log l where l.id = p_log_id for update;
  if v_found is null then
    return public.fp__invalid('That entry is already gone.');
  end if;
  if v_payout is not null then
    return public.fp__invalid('Paid entries can''t be deleted.');
  end if;
  if v_role <> 'parent' and v_logger is distinct from p_by_id then
    return public.fp__invalid('Only the person who logged it or a parent can delete it.');
  end if;

  delete from public.chore_log where id = p_log_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- -----------------------------------------------------------------------------
-- Payouts: parent pays a member's whole unpaid balance, atomically.
-- -----------------------------------------------------------------------------

-- p_expected_cents: the balance the parent saw. If anything changed since (a new log,
-- an undo), refuse instead of paying a different amount than they agreed to.
-- (Older versions had no p_expected_cents; drop that signature.)
drop function if exists public.fp_mark_chores_paid(text, uuid, text, uuid);
create or replace function public.fp_mark_chores_paid(
  p_passcode text, p_member_id uuid, p_expected_cents integer, p_note text, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth   text;
  v_role   text;
  v_ids    uuid[];
  v_amount integer;
  v_id     uuid;
begin
  v_auth := public.fp__check_passcode(p_passcode);
  if v_auth <> 'ok' then
    return jsonb_build_object('ok', false, 'error', v_auth);
  end if;
  v_role := public.fp__chore_role(p_by_id);
  if v_role is null then
    return public.fp__invalid('Unknown member; pick who you are again.');
  end if;
  if v_role <> 'parent' then
    return public.fp__invalid('Only a parent can do that.');
  end if;
  if p_member_id is null or not exists (select 1 from public.members m where m.id = p_member_id) then
    return public.fp__invalid('Unknown member.');
  end if;
  if p_note is null or char_length(p_note) > 500 then
    return public.fp__invalid('Keep the note under 500 characters.');
  end if;

  -- Lock exactly the unpaid rows being paid, and link only those rows, so a log
  -- inserted concurrently is never marked paid without being counted.
  select coalesce(pg_catalog.array_agg(x.id), '{}'), coalesce(sum(x.price_cents), 0)::integer
    into v_ids, v_amount
    from (select l.id, l.price_cents from public.chore_log l
           where l.member_id = p_member_id and l.payout_id is null
           for update) x;
  if v_amount <= 0 then
    return public.fp__invalid('Nothing to pay.');
  end if;
  if p_expected_cents is null or v_amount <> p_expected_cents then
    return public.fp__invalid('Balance changed, check again.');
  end if;

  insert into public.chore_payout (member_id, amount_cents, paid_by, note)
  values (p_member_id, v_amount, p_by_id, pg_catalog.btrim(p_note))
  returning id into v_id;
  update public.chore_log set payout_id = v_id where id = any (v_ids);

  return jsonb_build_object('ok', true, 'id', v_id::text, 'amountCents', v_amount);
end;
$$;

-- -----------------------------------------------------------------------------
-- Grants: helpers private; RPCs for anon/authenticated only.
-- -----------------------------------------------------------------------------

revoke all on function public.fp__chore_role(uuid)                    from public, anon, authenticated;
revoke all on function public.fp__chore_error(text, integer, text)    from public, anon, authenticated;

revoke all on function public.fp_get_chores(text, date)                                 from public, anon, authenticated;
revoke all on function public.fp_add_chore(text, text, integer, text, uuid)             from public, anon, authenticated;
revoke all on function public.fp_update_chore(text, uuid, text, integer, text, uuid)    from public, anon, authenticated;
revoke all on function public.fp_set_chore_archived(text, uuid, boolean, uuid)          from public, anon, authenticated;
revoke all on function public.fp_log_chore(text, uuid, uuid, date, text, uuid)          from public, anon, authenticated;
revoke all on function public.fp_delete_chore_log(text, uuid, uuid)                     from public, anon, authenticated;
revoke all on function public.fp_mark_chores_paid(text, uuid, integer, text, uuid)      from public, anon, authenticated;

grant execute on function public.fp_get_chores(text, date)                              to anon, authenticated;
grant execute on function public.fp_add_chore(text, text, integer, text, uuid)          to anon, authenticated;
grant execute on function public.fp_update_chore(text, uuid, text, integer, text, uuid) to anon, authenticated;
grant execute on function public.fp_set_chore_archived(text, uuid, boolean, uuid)       to anon, authenticated;
grant execute on function public.fp_log_chore(text, uuid, uuid, date, text, uuid)       to anon, authenticated;
grant execute on function public.fp_delete_chore_log(text, uuid, uuid)                  to anon, authenticated;
grant execute on function public.fp_mark_chores_paid(text, uuid, integer, text, uuid)   to anon, authenticated;

commit;
