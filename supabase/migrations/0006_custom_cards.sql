-- =============================================================================
-- Fairplayinator migration 0006: added cards and editable card details
-- =============================================================================
--
-- Run in the Supabase SQL editor AFTER 0005 (safe to run again). If you ever re-run
-- an earlier migration, run every later one again after it.
--
-- What it does
--   * card_state.details: what the family changed on a card (name, summary, suit, hours,
--     how often, tags, ages), as json with the app's field names. For a built-in card it
--     has only the changed fields (null = none); the deck itself lives in the app.
--   * card_state.custom: true for a card the family added. It is an ordinary card_state
--     row, so owner, notes, standard, CPE, allowance and delete work the same. Its
--     details have every field.
--   * fp_add_card and fp_set_card_details; fp_get_state returns the new fields;
--     card_event accepts 'card-added' and 'details-updated'.
-- =============================================================================

begin;

do $$
begin
  if to_regprocedure('public.fp_update_cpe(text,text,text,text,uuid)') is null then
    raise exception 'Run 0005_card_cpe.sql first';
  end if;
end $$;

alter table public.card_state add column if not exists details jsonb;
alter table public.card_state add column if not exists custom boolean not null default false;

alter table public.card_event drop constraint if exists card_event_kind_check;
alter table public.card_event add constraint card_event_kind_check check (kind in (
  'taken', 'released', 'dealt', 'in-play', 'out-of-play', 'msc-updated', 'notes-updated',
  'baseline-updated', 'pay-updated', 'deleted', 'restored', 'cpe-updated',
  'card-added', 'details-updated'));

-- Same as 0005 plus details / custom.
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
               'conception', cs.conception, 'planning', cs.planning, 'execution', cs.execution,
               'details', cs.details, 'custom', cs.custom,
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

-- Mirrors validateCardDetails in src/domain/validation.ts. p_full: every field required.
-- Types are checked before any cast, so bad input gives a message, not an error.
create or replace function public.fp__card_details_error(p_details jsonb, p_full boolean)
returns text
language plpgsql
immutable
security definer
set search_path = ''
as $$
declare
  v_keys constant text[] := array['name', 'summary', 'suit', 'hoursPerWeek', 'frequency', 'dailyGrind',
                                  'happyHand', 'expected', 'minOwnerAge', 'minHelperAge'];
  v_key  text;
  v_num  numeric;
begin
  if p_details is null or jsonb_typeof(p_details) <> 'object' then
    return 'Card details are missing.';
  end if;
  if exists (select 1 from jsonb_object_keys(p_details) k where k <> all (v_keys)) then
    return 'Unknown card field.';
  end if;
  if p_full and not p_details ?& v_keys then
    return 'Some card fields are missing.';
  end if;
  if p_details ? 'name' and (jsonb_typeof(p_details -> 'name') <> 'string'
       or pg_catalog.btrim(p_details ->> 'name', E' \t\r\n') = '' or char_length(p_details ->> 'name') > 80) then
    return 'Card name must be 1 to 80 characters.';
  end if;
  if p_details ? 'summary' and (jsonb_typeof(p_details -> 'summary') <> 'string'
       or char_length(p_details ->> 'summary') > 300) then
    return 'Keep the summary under 300 characters.';
  end if;
  if p_details ? 'suit' and not coalesce(
       p_details ->> 'suit' in ('home', 'out', 'caregiving', 'magic', 'wild', 'unicorn'), false) then
    return 'Pick a suit.';
  end if;
  if p_details ? 'frequency' and not coalesce(
       p_details ->> 'frequency' in ('daily', 'weekly', 'monthly', 'seasonal', 'occasional'), false) then
    return 'Pick how often it comes up.';
  end if;
  if p_details ? 'hoursPerWeek' then
    if jsonb_typeof(p_details -> 'hoursPerWeek') <> 'number' then
      return 'Hours per week must be 0 to 168.';
    end if;
    v_num := (p_details ->> 'hoursPerWeek')::numeric;
    if v_num < 0 or v_num > 168 then
      return 'Hours per week must be 0 to 168.';
    end if;
  end if;
  foreach v_key in array array['dailyGrind', 'happyHand', 'expected'] loop
    if p_details ? v_key and jsonb_typeof(p_details -> v_key) <> 'boolean' then
      return 'Tags must be on or off.';
    end if;
  end loop;
  foreach v_key in array array['minOwnerAge', 'minHelperAge'] loop
    if p_details ? v_key and not (v_key = 'minHelperAge' and jsonb_typeof(p_details -> v_key) = 'null') then
      if jsonb_typeof(p_details -> v_key) <> 'number' then
        return 'Ages must be whole numbers from 0 to 99.';
      end if;
      v_num := (p_details ->> v_key)::numeric;
      if v_num < 0 or v_num > 99 or v_num <> pg_catalog.trunc(v_num) then
        return 'Ages must be whole numbers from 0 to 99.';
      end if;
    end if;
  end loop;
  -- A null on either side compares as null, which is not an error.
  if (p_details ->> 'minHelperAge')::numeric > (p_details ->> 'minOwnerAge')::numeric then
    return 'The helper age can''t be older than the owner age.';
  end if;
  return null;
end;
$$;

create or replace function public.fp_add_card(p_session text, p_details jsonb, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_err    text;
  v_id     text;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  v_err := coalesce(public.fp__by_error(v_family, p_by_id), public.fp__card_details_error(p_details, true));
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;
  if (select count(*) from public.card_state cs where cs.family_id = v_family and cs.custom) >= 300 then
    return public.fp__invalid('A family can add up to 300 cards.');
  end if;
  v_id := 'custom-' || gen_random_uuid()::text;
  insert into public.card_state (family_id, card_id, custom, details, updated_at, updated_by)
  values (v_family, v_id, true, p_details, now(), p_by_id);
  insert into public.card_event (family_id, card_id, kind, by_id) values (v_family, v_id, 'card-added', p_by_id);
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- p_expected is the card's resulting "expected of everyone" value: the server doesn't know
-- the deck, and an expected card can't have an owner, so it is released here.
create or replace function public.fp_set_card_details(p_session text, p_card_id text, p_details jsonb, p_expected boolean, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_err    text;
  v_custom boolean;
  v_owner  uuid;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  if not coalesce(p_card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$', false) then
    return public.fp__invalid('Unknown card id.');
  end if;
  select cs.custom, cs.owner_id into v_custom, v_owner from public.card_state cs
   where cs.family_id = v_family and cs.card_id = p_card_id for update;
  v_err := coalesce(public.fp__by_error(v_family, p_by_id),
                    public.fp__card_details_error(p_details, coalesce(v_custom, false)));
  if v_err is not null then
    return public.fp__invalid(v_err);
  end if;

  insert into public.card_state (family_id, card_id, details, updated_at, updated_by)
  values (v_family, p_card_id, nullif(p_details, '{}'::jsonb), now(), p_by_id)
  on conflict (family_id, card_id) do update
    set details = excluded.details, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  insert into public.card_event (family_id, card_id, kind, by_id) values (v_family, p_card_id, 'details-updated', p_by_id);

  if coalesce(p_expected, false) and v_owner is not null then
    update public.card_state set owner_id = null, owned_since = null
     where family_id = v_family and card_id = p_card_id;
    insert into public.card_event (family_id, card_id, kind, from_id, by_id)
    values (v_family, p_card_id, 'released', v_owner, p_by_id);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.fp_get_state(text) from public, anon, authenticated;
revoke all on function public.fp__card_details_error(jsonb, boolean) from public, anon, authenticated;
revoke all on function public.fp_add_card(text, jsonb, uuid) from public, anon, authenticated;
revoke all on function public.fp_set_card_details(text, text, jsonb, boolean, uuid) from public, anon, authenticated;
grant execute on function public.fp_get_state(text) to anon, authenticated;
grant execute on function public.fp_add_card(text, jsonb, uuid) to anon, authenticated;
grant execute on function public.fp_set_card_details(text, text, jsonb, boolean, uuid) to anon, authenticated;

commit;

-- Make the API pick up the new functions right away.
notify pgrst, 'reload schema';
