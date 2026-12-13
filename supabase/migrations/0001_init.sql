-- =============================================================================
-- Fairplayinator: database schema and RPC API (migration 0001)
-- =============================================================================
--
-- What this is
--   The whole backend for the Fairplayinator family web app. The app is a static
--   site that talks to Supabase ONLY through the fp_* functions below, using the
--   public anon key. Every function is SECURITY DEFINER and checks a shared family
--   passcode before doing anything.
--
-- How to install
--   1. Open the Supabase dashboard -> SQL editor, paste this whole file, run it once.
--      (It is safe to run again: tables use IF NOT EXISTS, functions use
--      CREATE OR REPLACE, grants/revokes are idempotent.)
--   2. Set the family passcode (also in the SQL editor, as the postgres role):
--        select public.fp_set_passcode('your family passcode');
--      Run it again any time to change the passcode.
--
-- Security model (read this)
--   * The passcode is the ONLY protection. Anyone with the passcode and the
--     project URL + anon key (which ship in the static site) can read and change
--     everything. Pick a passcode that is not trivially guessable.
--   * Row Level Security is ENABLED on every table with NO policies, and all table
--     privileges are revoked from anon/authenticated, so direct table access via
--     the anon key (PostgREST /rest/v1/<table>) is denied. RLS is deliberately NOT
--     forced: the SECURITY DEFINER functions run as the table owner and rely on the
--     owner bypass.
--   * Brute force: 10 wrong passcodes from one trusted source (cf-connecting-ip or
--     x-real-ip; IPv6 grouped by /64) within 15 minutes locks that source out; 200
--     wrong passcodes from all sources within 15 minutes locks everyone out. See
--     fp__check_passcode. If you get locked out: delete from public.auth_attempt;
--   * Auth failures and validation failures are RETURNED as jsonb, never raised:
--       {"ok":false,"error":"unauthorized"}   wrong passcode
--       {"ok":false,"error":"locked"}         too many wrong attempts
--       {"ok":false,"error":"invalid","message":"..."}  bad input, nothing written
--     (Raising would roll back the failed-attempt row and the lockout would never
--     trigger.) Success is {"ok":true, ...}.
--   * Do NOT mark fp_verify_passcode / fp_get_state STABLE or IMMUTABLE: PostgREST
--     runs those in a read-only transaction and the failed-attempt insert would fail.
--
-- Validation rules mirror src/domain/validation.ts. Change both together.
-- The fp_get_state shape mirrors AppState in src/repo/types.ts.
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

create extension if not exists pgcrypto with schema extensions;

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------

create table if not exists public.members (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 40),
  role        text not null check (role in ('parent', 'adult', 'teen', 'child')),
  birth_year  integer check (birth_year is null or birth_year >= 1900),
  slot        text unique check (slot is null or slot in ('p1', 'p2', 'a1', 't1', 't2', 'm1', 'k1')),
  color       text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at  timestamptz not null default now()
);

create table if not exists public.card_state (
  card_id      text primary key check (card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$'),
  owner_id     uuid references public.members (id) on delete set null,
  owned_since  timestamptz,
  in_play      boolean,
  agreed_msc   text not null default '' check (char_length(agreed_msc) <= 4000),
  notes        text not null default '' check (char_length(notes) <= 4000),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.members (id) on delete set null
);

create table if not exists public.baseline_card (
  card_id         text primary key check (card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$'),
  is_placeholder  boolean not null default true,
  updated_at      timestamptz not null default now()
);

create table if not exists public.baseline_share (
  card_id    text not null references public.baseline_card (card_id) on delete cascade,
  member_id  uuid not null references public.members (id) on delete cascade,
  percent    integer not null check (percent between 1 and 100),
  primary key (card_id, member_id)
);

create table if not exists public.card_event (
  id       bigint generated always as identity primary key,
  card_id  text not null,
  kind     text not null check (kind in (
             'taken', 'released', 'dealt', 'in-play', 'out-of-play',
             'msc-updated', 'notes-updated', 'baseline-updated')),
  from_id  uuid references public.members (id) on delete set null,
  to_id    uuid references public.members (id) on delete set null,
  by_id    uuid references public.members (id) on delete set null,
  at       timestamptz not null default now()
);
create index if not exists card_event_at_idx on public.card_event (at desc, id desc);

create table if not exists public.check_in (
  id          uuid primary key default gen_random_uuid(),
  held_on     date not null,
  attendees   uuid[] not null default '{}',
  wins        text not null default '' check (char_length(wins) <= 4000),
  struggles   text not null default '' check (char_length(struggles) <= 4000),
  redeals     text not null default '' check (char_length(redeals) <= 4000),
  notes       text not null default '' check (char_length(notes) <= 4000),
  created_by  uuid references public.members (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- Private: the single passcode hash row.
create table if not exists public.app_secret (
  id             boolean primary key default true check (id),
  passcode_hash  text not null,
  updated_at     timestamptz not null default now()
);

-- Private: failed passcode attempts, for lockout.
create table if not exists public.auth_attempt (
  source  text not null,
  at      timestamptz not null default now()
);
create index if not exists auth_attempt_source_at_idx on public.auth_attempt (source, at);

-- -----------------------------------------------------------------------------
-- Lock tables down: RLS on (not forced), no policies, no direct privileges.
-- Supabase grants table/sequence privileges to anon/authenticated by default,
-- so revoke them explicitly.
-- -----------------------------------------------------------------------------

alter table public.members        enable row level security;
alter table public.card_state     enable row level security;
alter table public.baseline_card  enable row level security;
alter table public.baseline_share enable row level security;
alter table public.card_event     enable row level security;
alter table public.check_in       enable row level security;
alter table public.app_secret     enable row level security;
alter table public.auth_attempt   enable row level security;

revoke all on table
  public.members, public.card_state, public.baseline_card, public.baseline_share,
  public.card_event, public.check_in, public.app_secret, public.auth_attempt
  from public, anon, authenticated;

revoke all on sequence public.card_event_id_seq from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Internal helpers (not callable by clients)
-- -----------------------------------------------------------------------------

-- Returns 'ok' | 'unauthorized' | 'locked'. Records failed attempts. Never raises
-- on a bad passcode, so the attempt row is committed by the caller's transaction.
--
-- Source of an attempt, most trusted first:
--   1. cf-connecting-ip  (set by Cloudflare, which fronts Supabase; clients can't forge it)
--   2. x-real-ip         (set by Supabase's own proxy)
--   3. the LAST x-forwarded-for entry (appended by the nearest proxy; earlier
--      entries are client-controlled)
--   4. 'unknown'
-- IPv6 sources are grouped by /64, since one household or phone usually gets a
-- whole /64 and can rotate addresses inside it freely.
--
-- Limits:
--   * Per source: 10 failures in 15 minutes locks that source. Applied ONLY when
--     the source came from a trusted header (1 or 2). An x-forwarded-for-only or
--     'unknown' source may be forged or shared by unrelated people, so keying a
--     lockout on it would either be dodgeable or lock out bystanders; those
--     attempts are still logged and count toward the global cap.
--   * Global: 200 failures across all sources in 15 minutes locks everyone. This
--     caps distributed guessing, at the cost of a possible family-wide 15-minute
--     lockout during an attack.
-- The check + insert is serialized with a transaction-level advisory lock so
-- parallel requests can't overshoot the limits.
create or replace function public.fp__check_passcode(p_passcode text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_headers  json;
  v_source   text;
  v_trusted  boolean := true;
  v_xff      text[];
  v_hash     text;
  v_recent   integer;
  v_global   integer;
begin
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    v_headers := null;  -- malformed header JSON: treat as unknown source
  end;

  v_source := coalesce(
    nullif(pg_catalog.btrim(v_headers ->> 'cf-connecting-ip'), ''),
    nullif(pg_catalog.btrim(v_headers ->> 'x-real-ip'), ''));
  if v_source is null then
    v_trusted := false;
    v_xff := pg_catalog.string_to_array(v_headers ->> 'x-forwarded-for', ',');
    if v_xff is not null and pg_catalog.cardinality(v_xff) > 0 then
      v_source := nullif(pg_catalog.btrim(v_xff[pg_catalog.cardinality(v_xff)]), '');
    end if;
  end if;
  v_source := coalesce(v_source, 'unknown');

  -- IPv6: key on the /64. Junk that isn't an address keeps its raw text.
  if pg_catalog.strpos(v_source, ':') > 0 then
    begin
      v_source := pg_catalog.set_masklen(v_source::inet, 64)::cidr::text;
    exception when others then
      null;
    end;
  end if;

  -- One auth check at a time (held until the calling transaction ends).
  perform pg_catalog.pg_advisory_xact_lock(7239150412);

  -- Opportunistic pruning.
  delete from public.auth_attempt where at < now() - interval '1 day';

  select count(*) filter (where source = v_source), count(*)
    into v_recent, v_global
    from public.auth_attempt
   where at > now() - interval '15 minutes';
  if v_global >= 200 or (v_trusted and v_recent >= 10) then
    return 'locked';
  end if;

  select passcode_hash into v_hash from public.app_secret where id;

  if p_passcode is not null
     and v_hash is not null
     and extensions.crypt(p_passcode, v_hash) = v_hash then
    return 'ok';
  end if;

  insert into public.auth_attempt (source) values (v_source);
  return 'unauthorized';
end;
$$;

-- Returns null when the shares array is valid, else a human-readable message.
-- Rules: must be a JSON array of {"memberId": uuid, "percent": number}; percent 0
-- entries are dropped; the rest must be whole numbers 1..100, existing members,
-- each member at most once, summing to exactly 100. Empty (after drop) = nobody.
create or replace function public.fp__shares_error(p_shares jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_elem   jsonb;
  v_mid    text;
  v_pct    numeric;
  v_seen   text[] := '{}';
  v_total  numeric := 0;
  v_count  integer := 0;
begin
  if p_shares is null or jsonb_typeof(p_shares) <> 'array' then
    return 'Shares must be a list.';
  end if;

  for v_elem in select value from jsonb_array_elements(p_shares) loop
    if jsonb_typeof(v_elem) <> 'object'
       or jsonb_typeof(v_elem -> 'percent') is distinct from 'number' then
      return 'Each share must be a whole number from 0 to 100.';
    end if;
    v_pct := (v_elem ->> 'percent')::numeric;
    continue when v_pct = 0;
    if v_pct <> trunc(v_pct) or v_pct < 1 or v_pct > 100 then
      return 'Each share must be a whole number from 0 to 100.';
    end if;
    v_mid := case when jsonb_typeof(v_elem -> 'memberId') = 'string'
                  then lower(v_elem ->> 'memberId') end;
    if v_mid is null
       or v_mid !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or not exists (select 1 from public.members m where m.id = v_mid::uuid) then
      return 'A share refers to someone who is not in the family.';
    end if;
    if v_mid = any (v_seen) then
      return 'Each person can appear only once.';
    end if;
    v_seen := v_seen || v_mid;
    v_total := v_total + v_pct;
    v_count := v_count + 1;
  end loop;

  if v_count > 0 and v_total <> 100 then
    return pg_catalog.format('Shares must add up to 100%% (now %s%%).', v_total);
  end if;
  return null;
end;
$$;

-- Writes the normalized (non-zero) shares for one card, replacing existing ones.
-- Caller must have validated with fp__shares_error first.
create or replace function public.fp__write_shares(p_card_id text, p_shares jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.baseline_share where card_id = p_card_id;
  insert into public.baseline_share (card_id, member_id, percent)
  select p_card_id, (e ->> 'memberId')::uuid, (e ->> 'percent')::numeric::integer
    from jsonb_array_elements(p_shares) as e
   where (e ->> 'percent')::numeric <> 0;
end;
$$;

-- Shared response builders.
create or replace function public.fp__invalid(p_message text)
returns jsonb
language sql
immutable
security definer
set search_path = ''
as $$
  select jsonb_build_object('ok', false, 'error', 'invalid', 'message', p_message);
$$;

-- Validates an optional acting-member id. Returns null if ok, else a message.
create or replace function public.fp__by_error(p_by_id uuid)
returns text
language sql
security definer
set search_path = ''
as $$
  select case
    when p_by_id is null then null
    when exists (select 1 from public.members m where m.id = p_by_id) then null
    else 'Unknown member.'
  end;
$$;

-- -----------------------------------------------------------------------------
-- Public RPCs
-- -----------------------------------------------------------------------------

-- Returns {"ok":true} or {"ok":false,"error":"unauthorized"|"locked"}.
-- (Dropped first because an earlier draft returned boolean; CREATE OR REPLACE
-- cannot change a return type. Grants are re-applied at the end of this file.)
drop function if exists public.fp_verify_passcode(text);
create function public.fp_verify_passcode(p_passcode text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth text;
begin
  v_auth := public.fp__check_passcode(p_passcode);
  if v_auth = 'ok' then
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'error', v_auth);
end;
$$;

create or replace function public.fp_get_state(p_passcode text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth  text;
  v_state jsonb;
begin
  v_auth := public.fp__check_passcode(p_passcode);
  if v_auth <> 'ok' then
    return jsonb_build_object('ok', false, 'error', v_auth);
  end if;

  select jsonb_build_object(
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id::text,
               'name', m.name,
               'role', m.role,
               'birthYear', m.birth_year,
               'slot', m.slot,
               'color', m.color,
               'createdAt', m.created_at)
             order by m.created_at, m.id)
        from public.members m), '[]'::jsonb),
    'cardStates', coalesce((
      select jsonb_object_agg(cs.card_id, jsonb_build_object(
               'cardId', cs.card_id,
               'ownerId', cs.owner_id::text,
               'ownedSince', cs.owned_since,
               'inPlay', cs.in_play,
               'agreedMsc', cs.agreed_msc,
               'notes', cs.notes,
               'updatedAt', cs.updated_at,
               'updatedBy', cs.updated_by::text))
        from public.card_state cs), '{}'::jsonb),
    'baselines', coalesce((
      select jsonb_object_agg(bc.card_id, jsonb_build_object(
               'cardId', bc.card_id,
               'isPlaceholder', bc.is_placeholder,
               'shares', coalesce((
                  select jsonb_agg(jsonb_build_object(
                           'memberId', bs.member_id::text,
                           'percent', bs.percent)
                         order by bs.percent desc, bs.member_id)
                    from public.baseline_share bs
                   where bs.card_id = bc.card_id), '[]'::jsonb),
               'updatedAt', bc.updated_at))
        from public.baseline_card bc), '{}'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id::text,
               'cardId', e.card_id,
               'kind', e.kind,
               'fromId', e.from_id::text,
               'toId', e.to_id::text,
               'byId', e.by_id::text,
               'at', e.at)
             order by e.at desc, e.id desc)
        from (select * from public.card_event
               order by at desc, id desc
               limit 500) e), '[]'::jsonb),
    'checkIns', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id::text,
               'heldOn', pg_catalog.to_char(c.held_on, 'YYYY-MM-DD'),
               'attendees', to_jsonb(c.attendees::text[]),
               'wins', c.wins,
               'struggles', c.struggles,
               'redeals', c.redeals,
               'notes', c.notes,
               'createdBy', c.created_by::text,
               'createdAt', c.created_at)
             order by c.held_on desc, c.created_at desc, c.id desc)
        from public.check_in c), '[]'::jsonb)
  ) into v_state;

  return jsonb_build_object('ok', true, 'state', v_state);
end;
$$;

create or replace function public.fp_deal_card(
  p_passcode text, p_card_id text, p_to_id uuid, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth text;
  v_err  text;
  v_old  uuid;
begin
  v_auth := public.fp__check_passcode(p_passcode);
  if v_auth <> 'ok' then
    return jsonb_build_object('ok', false, 'error', v_auth);
  end if;

  if not coalesce(p_card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$', false) then
    return public.fp__invalid('Unknown card id.');
  end if;
  if p_to_id is null
     or not exists (select 1 from public.members m where m.id = p_to_id) then
    return public.fp__invalid('Unknown member.');
  end if;
  v_err := public.fp__by_error(p_by_id);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;

  select owner_id into v_old from public.card_state where card_id = p_card_id for update;
  if v_old is not distinct from p_to_id then
    return jsonb_build_object('ok', true);
  end if;

  insert into public.card_state (card_id, owner_id, owned_since, updated_at, updated_by)
  values (p_card_id, p_to_id, now(), now(), p_by_id)
  on conflict (card_id) do update
    set owner_id = excluded.owner_id,
        owned_since = excluded.owned_since,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;

  insert into public.card_event (card_id, kind, from_id, to_id, by_id)
  values (p_card_id,
          case when p_to_id is not distinct from p_by_id then 'taken' else 'dealt' end,
          v_old, p_to_id, p_by_id);

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.fp_release_card(
  p_passcode text, p_card_id text, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth text;
  v_err  text;
  v_old  uuid;
begin
  v_auth := public.fp__check_passcode(p_passcode);
  if v_auth <> 'ok' then
    return jsonb_build_object('ok', false, 'error', v_auth);
  end if;

  if not coalesce(p_card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$', false) then
    return public.fp__invalid('Unknown card id.');
  end if;
  v_err := public.fp__by_error(p_by_id);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;

  select owner_id into v_old from public.card_state where card_id = p_card_id for update;
  if v_old is null then
    return jsonb_build_object('ok', true);
  end if;

  update public.card_state
     set owner_id = null, owned_since = null, updated_at = now(), updated_by = p_by_id
   where card_id = p_card_id;

  insert into public.card_event (card_id, kind, from_id, to_id, by_id)
  values (p_card_id, 'released', v_old, null, p_by_id);

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.fp_set_in_play(
  p_passcode text, p_card_id text, p_in_play boolean, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth text;
  v_err  text;
begin
  v_auth := public.fp__check_passcode(p_passcode);
  if v_auth <> 'ok' then
    return jsonb_build_object('ok', false, 'error', v_auth);
  end if;

  if not coalesce(p_card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$', false) then
    return public.fp__invalid('Unknown card id.');
  end if;
  if p_in_play is null then
    return public.fp__invalid('Pick in play or out of play.');
  end if;
  v_err := public.fp__by_error(p_by_id);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;

  insert into public.card_state (card_id, in_play, updated_at, updated_by)
  values (p_card_id, p_in_play, now(), p_by_id)
  on conflict (card_id) do update
    set in_play = excluded.in_play,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;

  insert into public.card_event (card_id, kind, by_id)
  values (p_card_id, case when p_in_play then 'in-play' else 'out-of-play' end, p_by_id);

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.fp_update_msc(
  p_passcode text, p_card_id text, p_text text, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth text;
  v_err  text;
begin
  v_auth := public.fp__check_passcode(p_passcode);
  if v_auth <> 'ok' then
    return jsonb_build_object('ok', false, 'error', v_auth);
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
  v_err := public.fp__by_error(p_by_id);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;

  insert into public.card_state (card_id, agreed_msc, updated_at, updated_by)
  values (p_card_id, p_text, now(), p_by_id)
  on conflict (card_id) do update
    set agreed_msc = excluded.agreed_msc,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;

  insert into public.card_event (card_id, kind, by_id)
  values (p_card_id, 'msc-updated', p_by_id);

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.fp_update_notes(
  p_passcode text, p_card_id text, p_text text, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth text;
  v_err  text;
begin
  v_auth := public.fp__check_passcode(p_passcode);
  if v_auth <> 'ok' then
    return jsonb_build_object('ok', false, 'error', v_auth);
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
  v_err := public.fp__by_error(p_by_id);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;

  insert into public.card_state (card_id, notes, updated_at, updated_by)
  values (p_card_id, p_text, now(), p_by_id)
  on conflict (card_id) do update
    set notes = excluded.notes,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;

  insert into public.card_event (card_id, kind, by_id)
  values (p_card_id, 'notes-updated', p_by_id);

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.fp_save_baseline(
  p_passcode text, p_card_id text, p_shares jsonb, p_is_placeholder boolean, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth text;
  v_err  text;
begin
  v_auth := public.fp__check_passcode(p_passcode);
  if v_auth <> 'ok' then
    return jsonb_build_object('ok', false, 'error', v_auth);
  end if;

  if not coalesce(p_card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$', false) then
    return public.fp__invalid('Unknown card id.');
  end if;
  if p_is_placeholder is null then
    return public.fp__invalid('Missing placeholder flag.');
  end if;
  v_err := public.fp__by_error(p_by_id);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;
  v_err := public.fp__shares_error(p_shares);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;

  insert into public.baseline_card (card_id, is_placeholder, updated_at)
  values (p_card_id, p_is_placeholder, now())
  on conflict (card_id) do update
    set is_placeholder = excluded.is_placeholder,
        updated_at = excluded.updated_at;

  perform public.fp__write_shares(p_card_id, p_shares);

  insert into public.card_event (card_id, kind, by_id)
  values (p_card_id, 'baseline-updated', p_by_id);

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.fp_seed_baselines(
  p_passcode text, p_mapping jsonb, p_by_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth     text;
  v_err      text;
  v_key      text;
  v_shares   jsonb;
  v_inserted text;
  v_count    integer := 0;
begin
  v_auth := public.fp__check_passcode(p_passcode);
  if v_auth <> 'ok' then
    return jsonb_build_object('ok', false, 'error', v_auth);
  end if;

  if p_mapping is null or jsonb_typeof(p_mapping) <> 'object' then
    return public.fp__invalid('Mapping must be an object of card id to shares.');
  end if;
  v_err := public.fp__by_error(p_by_id);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;

  -- Validate everything before writing anything.
  for v_key, v_shares in select key, value from jsonb_each(p_mapping) loop
    if v_key !~ '^[a-z0-9][a-z0-9-]{0,99}$' then
      return public.fp__invalid(pg_catalog.format('Unknown card id: %s', pg_catalog.left(v_key, 100)));
    end if;
    v_err := public.fp__shares_error(v_shares);
    if v_err is not null then
      return public.fp__invalid(pg_catalog.format('%s: %s', v_key, v_err));
    end if;
  end loop;

  for v_key, v_shares in select key, value from jsonb_each(p_mapping) order by key loop
    v_inserted := null;
    insert into public.baseline_card (card_id, is_placeholder, updated_at)
    values (v_key, true, now())
    on conflict (card_id) do nothing
    returning card_id into v_inserted;

    if v_inserted is not null then
      perform public.fp__write_shares(v_key, v_shares);
      insert into public.card_event (card_id, kind, by_id)
      values (v_key, 'baseline-updated', p_by_id);
      v_count := v_count + 1;
    end if;
  end loop;

  return jsonb_build_object('ok', true, 'inserted', v_count);
end;
$$;

create or replace function public.fp_add_check_in(
  p_passcode text, p_held_on date, p_attendees uuid[],
  p_wins text, p_struggles text, p_redeals text, p_notes text, p_by_id uuid)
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

  if p_held_on is null then
    return public.fp__invalid('Pick a date.');
  end if;
  if exists (
       select 1 from unnest(coalesce(p_attendees, '{}'::uuid[])) as a(id)
        where a.id is null
           or not exists (select 1 from public.members m where m.id = a.id)) then
    return public.fp__invalid('An attendee is not in the family.');
  end if;
  if p_wins is null or p_struggles is null or p_redeals is null or p_notes is null then
    return public.fp__invalid('Text is missing.');
  end if;
  if greatest(char_length(p_wins), char_length(p_struggles),
              char_length(p_redeals), char_length(p_notes)) > 4000 then
    return public.fp__invalid('Keep it under 4000 characters.');
  end if;
  v_err := public.fp__by_error(p_by_id);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;

  insert into public.check_in (held_on, attendees, wins, struggles, redeals, notes, created_by)
  values (p_held_on, coalesce(p_attendees, '{}'::uuid[]), p_wins, p_struggles, p_redeals, p_notes, p_by_id)
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id::text);
end;
$$;

create or replace function public.fp_upsert_member(
  p_passcode text, p_id uuid, p_name text, p_role text, p_birth_year integer,
  p_slot text, p_color text, p_by_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth text;
  v_err  text;
  v_name text;
  v_id   uuid;
begin
  v_auth := public.fp__check_passcode(p_passcode);
  if v_auth <> 'ok' then
    return jsonb_build_object('ok', false, 'error', v_auth);
  end if;

  v_err := public.fp__by_error(p_by_id);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;
  if p_id is not null
     and not exists (select 1 from public.members m where m.id = p_id) then
    return public.fp__invalid('Unknown member.');
  end if;

  -- Same order and messages as validateMember() in src/domain/validation.ts.
  v_name := pg_catalog.regexp_replace(coalesce(p_name, ''), '^\s+|\s+$', '', 'g');
  if char_length(v_name) < 1 or char_length(v_name) > 40 then
    return public.fp__invalid('Name must be 1 to 40 characters.');
  end if;
  if p_role is null or p_role not in ('parent', 'adult', 'teen', 'child') then
    return public.fp__invalid('Pick a role.');
  end if;
  if p_birth_year is not null
     and (p_birth_year < 1900
          or p_birth_year > extract(year from now())::integer) then
    return public.fp__invalid('Birth year looks wrong.');
  end if;
  if p_slot is not null then
    if p_slot not in ('p1', 'p2', 'a1', 't1', 't2', 'm1', 'k1') then
      return public.fp__invalid('Unknown slot.');
    end if;
    if exists (select 1 from public.members m
                where m.slot = p_slot and m.id is distinct from p_id) then
      return public.fp__invalid(pg_catalog.format('Slot %s is already taken by someone else.', p_slot));
    end if;
  end if;
  if not coalesce(p_color ~ '^#[0-9a-fA-F]{6}$', false) then
    return public.fp__invalid('Color must look like #2563eb.');
  end if;

  if p_id is null then
    insert into public.members (name, role, birth_year, slot, color)
    values (v_name, p_role, p_birth_year, p_slot, p_color)
    returning id into v_id;
  else
    update public.members
       set name = v_name, role = p_role, birth_year = p_birth_year,
           slot = p_slot, color = p_color
     where id = p_id
    returning id into v_id;
  end if;

  return jsonb_build_object('ok', true, 'id', v_id::text);
end;
$$;

create or replace function public.fp_delete_member(
  p_passcode text, p_member_id uuid, p_by_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth text;
  v_err  text;
  v_by   uuid;
begin
  v_auth := public.fp__check_passcode(p_passcode);
  if v_auth <> 'ok' then
    return jsonb_build_object('ok', false, 'error', v_auth);
  end if;

  if p_member_id is null
     or not exists (select 1 from public.members m where m.id = p_member_id) then
    return public.fp__invalid('Unknown member.');
  end if;
  v_by := case when p_by_id = p_member_id then null else p_by_id end;
  v_err := public.fp__by_error(v_by);
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;

  -- 1. Their baselines become placeholders again (before the shares disappear).
  --    A baseline left with no shares at all is removed ("not recorded yet"),
  --    so it can't be mistaken for a deliberate "nobody does this".
  update public.baseline_card bc
     set is_placeholder = true, updated_at = now()
   where exists (select 1 from public.baseline_share bs
                  where bs.card_id = bc.card_id and bs.member_id = p_member_id);
  delete from public.baseline_card bc
   where exists (select 1 from public.baseline_share bs
                  where bs.card_id = bc.card_id and bs.member_id = p_member_id)
     and not exists (select 1 from public.baseline_share bs
                      where bs.card_id = bc.card_id and bs.member_id <> p_member_id);
  delete from public.baseline_share where member_id = p_member_id;

  -- 2. Release every card they own, logging while from_id is still valid
  --    (it becomes null via ON DELETE SET NULL when the member row goes).
  insert into public.card_event (card_id, kind, from_id, to_id, by_id)
  select cs.card_id, 'released', p_member_id, null, v_by
    from public.card_state cs
   where cs.owner_id = p_member_id
   order by cs.card_id;
  update public.card_state
     set owner_id = null, owned_since = null, updated_at = now(), updated_by = v_by
   where owner_id = p_member_id;

  -- 3. Remove them from check-in attendee lists.
  update public.check_in
     set attendees = pg_catalog.array_remove(attendees, p_member_id)
   where p_member_id = any (attendees);

  -- 4. Delete the member.
  delete from public.members where id = p_member_id;

  return jsonb_build_object('ok', true);
end;
$$;

-- Admin only: run from the SQL editor as postgres. Not callable by clients.
create or replace function public.fp_set_passcode(p_new text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_new is null or char_length(p_new) < 10 then
    raise exception 'Passcode must be at least 10 characters (a short passphrase works well).';
  end if;
  insert into public.app_secret (id, passcode_hash, updated_at)
  values (true, extensions.crypt(p_new, extensions.gen_salt('bf')), now())
  on conflict (id) do update
    set passcode_hash = excluded.passcode_hash,
        updated_at = excluded.updated_at;
end;
$$;

-- -----------------------------------------------------------------------------
-- Function privileges
-- -----------------------------------------------------------------------------

-- Internal helpers and the admin function: nobody but the owner.
revoke all on function public.fp__check_passcode(text)             from public, anon, authenticated;
revoke all on function public.fp__shares_error(jsonb)              from public, anon, authenticated;
revoke all on function public.fp__write_shares(text, jsonb)        from public, anon, authenticated;
revoke all on function public.fp__invalid(text)                    from public, anon, authenticated;
revoke all on function public.fp__by_error(uuid)                   from public, anon, authenticated;
revoke all on function public.fp_set_passcode(text)                from public, anon, authenticated;

-- Client RPCs.
revoke all on function public.fp_verify_passcode(text)                                   from public, anon, authenticated;
revoke all on function public.fp_get_state(text)                                         from public, anon, authenticated;
revoke all on function public.fp_deal_card(text, text, uuid, uuid)                       from public, anon, authenticated;
revoke all on function public.fp_release_card(text, text, uuid)                          from public, anon, authenticated;
revoke all on function public.fp_set_in_play(text, text, boolean, uuid)                  from public, anon, authenticated;
revoke all on function public.fp_update_msc(text, text, text, uuid)                      from public, anon, authenticated;
revoke all on function public.fp_update_notes(text, text, text, uuid)                    from public, anon, authenticated;
revoke all on function public.fp_save_baseline(text, text, jsonb, boolean, uuid)         from public, anon, authenticated;
revoke all on function public.fp_seed_baselines(text, jsonb, uuid)                       from public, anon, authenticated;
revoke all on function public.fp_add_check_in(text, date, uuid[], text, text, text, text, uuid) from public, anon, authenticated;
revoke all on function public.fp_upsert_member(text, uuid, text, text, integer, text, text, uuid) from public, anon, authenticated;
revoke all on function public.fp_delete_member(text, uuid, uuid)                         from public, anon, authenticated;

grant execute on function public.fp_verify_passcode(text)                                   to anon, authenticated;
grant execute on function public.fp_get_state(text)                                         to anon, authenticated;
grant execute on function public.fp_deal_card(text, text, uuid, uuid)                       to anon, authenticated;
grant execute on function public.fp_release_card(text, text, uuid)                          to anon, authenticated;
grant execute on function public.fp_set_in_play(text, text, boolean, uuid)                  to anon, authenticated;
grant execute on function public.fp_update_msc(text, text, text, uuid)                      to anon, authenticated;
grant execute on function public.fp_update_notes(text, text, text, uuid)                    to anon, authenticated;
grant execute on function public.fp_save_baseline(text, text, jsonb, boolean, uuid)         to anon, authenticated;
grant execute on function public.fp_seed_baselines(text, jsonb, uuid)                       to anon, authenticated;
grant execute on function public.fp_add_check_in(text, date, uuid[], text, text, text, text, uuid) to anon, authenticated;
grant execute on function public.fp_upsert_member(text, uuid, text, text, integer, text, text, uuid) to anon, authenticated;
grant execute on function public.fp_delete_member(text, uuid, uuid)                         to anon, authenticated;

commit;
