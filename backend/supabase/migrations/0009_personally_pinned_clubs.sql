-- ============================================================================
-- 0009: private, cross-device personal club pins
-- ============================================================================

-- A club id is a client-owned slug, not necessarily a UUID. Pins are strictly
-- personal: authenticated users may SELECT only their own rows, and every write
-- goes through toggle_club_pin below. No aggregate/admin favorite lists exist.
-- Safe to rerun after a 42P07 "relation already exists" SQL Editor error: keep
-- the table and its pins, then reapply this migration's policy and RPC definitions.
create table if not exists public.club_pins (
  user_id uuid not null references auth.users (id) on delete cascade,
  club_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, club_id),
  constraint club_pins_club_id_valid check (
    club_id = btrim(club_id)
    and char_length(club_id) between 1 and 80
    and club_id !~ '[[:cntrl:]]'
    and position(chr(127) in club_id) = 0
  )
);

alter table public.club_pins enable row level security;
revoke all on public.club_pins from public, anon, authenticated, service_role;
grant select on public.club_pins to authenticated;
grant select, insert, update, delete on public.club_pins to service_role;

drop policy if exists club_pins_select_own on public.club_pins;
create policy club_pins_select_own on public.club_pins
  for select to authenticated
  using (user_id = auth.uid());

-- Return only the caller's canonical club ids. In particular, do not return a
-- user id, profile data, per-club counts, or any ranking information.
create or replace function public.get_my_club_pins()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if v_uid is null or not exists (
    select 1
    from public.profiles
    where id = v_uid and is_active
  ) then
    raise exception 'an active signed-in profile is required'
      using errcode = '42501';
  end if;

  select coalesce(
    jsonb_agg(jsonb_build_object('club_id', pin.club_id) order by pin.club_id),
    '[]'::jsonb
  ) into v_result
  from public.club_pins as pin
  where pin.user_id = v_uid;

  return v_result;
end;
$$;

revoke all on function public.get_my_club_pins()
  from public, anon, authenticated, service_role;
grant execute on function public.get_my_club_pins() to authenticated;

-- Locking the active own-profile row serializes toggles for one account across
-- devices, so concurrent requests cannot both take the same initial branch and
-- collide on the (user_id, club_id) primary key. Authorization precedes all
-- caller-controlled validation, and every row operation is scoped to auth.uid().
create or replace function public.toggle_club_pin(p_club_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_active boolean;
  v_club_id text;
  v_existing_club_id text;
begin
  if v_uid is not null then
    select profile.is_active into v_is_active
    from public.profiles as profile
    where profile.id = v_uid
    for update;
  end if;

  if v_uid is null or v_is_active is not true then
    raise exception 'an active signed-in profile is required'
      using errcode = '42501';
  end if;

  v_club_id := btrim(p_club_id);
  if v_club_id is null
     or char_length(v_club_id) not between 1 and 80
     or v_club_id ~ '[[:cntrl:]]'
     or position(chr(127) in v_club_id) > 0 then
    raise exception 'club id must be trimmed, nonempty, at most 80 characters, and contain no control characters'
      using errcode = '22023';
  end if;

  delete from public.club_pins
  where user_id = v_uid and club_id = v_club_id
  returning club_id into v_existing_club_id;

  if v_existing_club_id is not null then
    return jsonb_build_object('club_id', v_club_id, 'pinned', false);
  end if;

  insert into public.club_pins (user_id, club_id)
  values (v_uid, v_club_id);

  return jsonb_build_object('club_id', v_club_id, 'pinned', true);
end;
$$;

revoke all on function public.toggle_club_pin(text)
  from public, anon, authenticated, service_role;
grant execute on function public.toggle_club_pin(text) to authenticated;
