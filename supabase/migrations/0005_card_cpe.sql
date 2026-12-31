-- =============================================================================
-- Fairplayinator migration 0005: editable CPE
-- =============================================================================
--
-- Run in the Supabase SQL editor AFTER 0004 (safe to run again). If you ever re-run
-- 0004, run this file again right after it: 0004 drops and recreates every fp_*
-- function, which removes the ones below.
--
-- What it does
--   * card_state gets conception / planning / execution: the family's own wording.
--     null means "use the deck's text" (the deck lives in the app, not here).
--   * fp_update_cpe edits one part at a time, so two people editing different parts
--     don't overwrite each other. Blank text goes back to the deck's.
--   * fp_get_state returns the new fields; card_event accepts 'cpe-updated'.
--
-- The minimum standard needs no change here: it stays in card_state.agreed_msc.
-- =============================================================================

begin;

do $$
begin
  if to_regclass('public.families') is null
     or to_regprocedure('public.fp__session(text)') is null then
    raise exception 'Run 0004_multi_family.sql first';
  end if;
end $$;

alter table public.card_state add column if not exists conception text;
alter table public.card_state add column if not exists planning   text;
alter table public.card_state add column if not exists execution  text;

alter table public.card_event drop constraint if exists card_event_kind_check;
alter table public.card_event add constraint card_event_kind_check check (kind in (
  'taken', 'released', 'dealt', 'in-play', 'out-of-play', 'msc-updated', 'notes-updated',
  'baseline-updated', 'pay-updated', 'deleted', 'restored', 'cpe-updated'));

-- Same as 0004 plus conception / planning / execution.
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

create or replace function public.fp_update_cpe(p_session text, p_card_id text, p_part text, p_text text, p_by_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
  v_err    text;
  v_text   text;
begin
  v_family := public.fp__session(p_session);
  if v_family is null then
    return public.fp__unauthorized();
  end if;
  if not coalesce(p_card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$', false) then
    return public.fp__invalid('Unknown card id.');
  end if;
  if not coalesce(p_part in ('conception', 'planning', 'execution'), false) then
    return public.fp__invalid('Pick conception, planning or execution.');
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

  v_text := nullif(pg_catalog.btrim(p_text, E' \t\r\n'), '');
  insert into public.card_state as cs (family_id, card_id, conception, planning, execution, updated_at, updated_by)
  values (v_family, p_card_id,
          case when p_part = 'conception' then v_text end,
          case when p_part = 'planning'   then v_text end,
          case when p_part = 'execution'  then v_text end,
          now(), p_by_id)
  on conflict (family_id, card_id) do update
    set conception = case when p_part = 'conception' then v_text else cs.conception end,
        planning   = case when p_part = 'planning'   then v_text else cs.planning end,
        execution  = case when p_part = 'execution'  then v_text else cs.execution end,
        updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  insert into public.card_event (family_id, card_id, kind, by_id) values (v_family, p_card_id, 'cpe-updated', p_by_id);
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.fp_get_state(text) from public, anon, authenticated;
revoke all on function public.fp_update_cpe(text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.fp_get_state(text) to anon, authenticated;
grant execute on function public.fp_update_cpe(text, text, text, text, uuid) to anon, authenticated;

commit;

-- Make the API pick up the new function right away.
notify pgrst, 'reload schema';
