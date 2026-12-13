-- =============================================================================
-- Fairplayinator migration 0002: per-family allowance overrides
-- =============================================================================
--
-- Run once in the Supabase SQL editor AFTER 0001_init.sql (safe to run again).
-- Fresh projects: run 0001 then 0002.
--
-- Adds card_state.pay_cents: a parent's override of a card's allowance, in weekly
-- cents. null = use the default from the app's deck data, 0 = unpaid, otherwise
-- 1..100000 (up to $1,000/week). Adds fp_set_card_pay (parents only) and
-- replaces fp_get_state so it returns payCents for each card state.
-- The app keeps working without this migration (pay just isn't editable).
-- Same security model as 0001: SECURITY DEFINER, passcode + lockout via
-- fp__check_passcode, results returned as jsonb, never raised on auth failure.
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

alter table public.card_state
  add column if not exists pay_cents integer;

alter table public.card_state
  drop constraint if exists card_state_pay_cents_check;
alter table public.card_state
  add constraint card_state_pay_cents_check
  check (pay_cents is null or pay_cents between 0 and 100000);

-- Allow the new event kind (0001 created the check inline, so its name is the default).
alter table public.card_event
  drop constraint if exists card_event_kind_check;
alter table public.card_event
  add constraint card_event_kind_check check (kind in (
    'taken', 'released', 'dealt', 'in-play', 'out-of-play',
    'msc-updated', 'notes-updated', 'baseline-updated', 'pay-updated'));

-- -----------------------------------------------------------------------------
-- fp_set_card_pay: parents only. p_cents null = back to the default, 0 = unpaid.
-- -----------------------------------------------------------------------------
create or replace function public.fp_set_card_pay(
  p_passcode text, p_card_id text, p_cents integer, p_by_id uuid)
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

  if not coalesce(p_card_id ~ '^[a-z0-9][a-z0-9-]{0,99}$', false) then
    return public.fp__invalid('Unknown card id.');
  end if;
  if p_cents is not null and (p_cents < 0 or p_cents > 100000) then
    return public.fp__invalid('Pay must be between $0 and $1,000 a week.');
  end if;
  if p_by_id is null then
    return public.fp__invalid('Only a parent can change allowances.');
  end if;
  select m.role into v_role from public.members m where m.id = p_by_id;
  if v_role is null then
    return public.fp__invalid('Unknown member.');
  end if;
  if v_role <> 'parent' then
    return public.fp__invalid('Only a parent can change allowances.');
  end if;

  insert into public.card_state (card_id, pay_cents, updated_at, updated_by)
  values (p_card_id, p_cents, now(), p_by_id)
  on conflict (card_id) do update
    set pay_cents = excluded.pay_cents,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;

  insert into public.card_event (card_id, kind, by_id)
  values (p_card_id, 'pay-updated', p_by_id);

  return jsonb_build_object('ok', true);
end;
$$;

-- -----------------------------------------------------------------------------
-- fp_get_state: same as 0001, plus payCents on each card state.
-- -----------------------------------------------------------------------------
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
               'payCents', cs.pay_cents,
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

revoke all on function public.fp_set_card_pay(text, text, integer, uuid) from public, anon, authenticated;
revoke all on function public.fp_get_state(text)                         from public, anon, authenticated;
grant execute on function public.fp_set_card_pay(text, text, integer, uuid) to anon, authenticated;
grant execute on function public.fp_get_state(text)                         to anon, authenticated;

commit;
