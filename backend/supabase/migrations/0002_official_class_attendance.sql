-- ============================================================================
-- 0002: CR-managed official attendance for a whole class session
-- ============================================================================

alter table public.attendance_marks
  add column is_official boolean not null default false,
  add column recorded_by uuid references auth.users (id) on delete set null;

create index attendance_marks_session_id_idx
  on public.attendance_marks (session_id);

-- The self-service row cap must not let one student block an atomic whole-class
-- save. Official rows can be created only by the CR-only security-definer RPC below.
create or replace function public.limit_attendance_rows()
returns trigger
language plpgsql
as $$
begin
  if not new.is_official
     and (select count(*) from public.attendance_marks where user_id = new.user_id) >= 600 then
    raise exception 'attendance row limit reached (600 per student)' using errcode = '54000';
  end if;
  return new;
end;
$$;

-- Self-service applies only to unofficial rows. In particular, an official row
-- cannot first be made unofficial by its student and then changed or removed.
drop policy attendance_own_insert on public.attendance_marks;
drop policy attendance_own_update on public.attendance_marks;
drop policy attendance_own_delete on public.attendance_marks;

create policy attendance_own_insert on public.attendance_marks
  for insert to authenticated
  with check (user_id = auth.uid() and not is_official);
create policy attendance_own_update on public.attendance_marks
  for update to authenticated
  using (user_id = auth.uid() and not is_official)
  with check (user_id = auth.uid() and not is_official);
create policy attendance_own_delete on public.attendance_marks
  for delete to authenticated
  using (user_id = auth.uid() and not is_official);

-- The CR sees the whole roster, but only marks saved through the official RPC.
-- A left join keeps students with no official mark in the result.
create function public.get_session_attendance(p_session_id text)
returns table (
  user_id uuid,
  roll_no text,
  display_name text,
  status char(1),
  is_official boolean
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'cr'
  ) then
    raise exception 'only a CR can read official session attendance'
      using errcode = '42501';
  end if;

  if p_session_id is null
     or p_session_id !~ '^\d{4}-\d{2}-\d{2}\|\d{2}:\d{2}\|.{1,80}$' then
    raise exception 'invalid session id'
      using errcode = '22023';
  end if;

  return query
    select
      profile.id,
      profile.roll_no,
      profile.display_name,
      mark.status,
      coalesce(mark.is_official, false)
    from public.profiles as profile
    left join public.attendance_marks as mark
      on mark.user_id = profile.id
     and mark.session_id = p_session_id
     and mark.is_official
    order by profile.roll_no;
end;
$$;

revoke all on function public.get_session_attendance(text) from public, anon, authenticated;
grant execute on function public.get_session_attendance(text) to authenticated;

-- Save is one upsert statement, so concurrent profile/attendance changes cannot
-- leave a partially written class list. Existing self marks become official.
create function public.set_session_attendance(
  p_session_id text,
  p_absent_user_ids uuid[]
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  affected_rows integer;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'cr'
  ) then
    raise exception 'only a CR can save official session attendance'
      using errcode = '42501';
  end if;

  if p_session_id is null
     or p_session_id !~ '^\d{4}-\d{2}-\d{2}\|\d{2}:\d{2}\|.{1,80}$' then
    raise exception 'invalid session id'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from pg_catalog.unnest(p_absent_user_ids) as absent (user_id)
    left join public.profiles as profile on profile.id = absent.user_id
    where absent.user_id is null or profile.id is null
  ) then
    raise exception 'absent list contains a user who is not in profiles'
      using errcode = '22023';
  end if;

  insert into public.attendance_marks (
    user_id,
    session_id,
    status,
    is_official,
    recorded_by
  )
  select
    profile.id,
    p_session_id,
    case
      when profile.id = any (coalesce(p_absent_user_ids, '{}'::uuid[])) then 'A'::char(1)
      else 'P'::char(1)
    end,
    true,
    auth.uid()
  from public.profiles as profile
  on conflict (user_id, session_id) do update
    set status = excluded.status,
        is_official = true,
        recorded_by = excluded.recorded_by;

  get diagnostics affected_rows = row_count;
  return affected_rows;
end;
$$;

revoke all on function public.set_session_attendance(text, uuid[]) from public, anon, authenticated;
grant execute on function public.set_session_attendance(text, uuid[]) to authenticated;
