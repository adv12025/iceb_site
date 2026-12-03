-- ============================================================================
-- 0004: CR-managed extra classes with public schedule-only reads
-- ============================================================================

create table public.extra_classes (
  id          uuid primary key default gen_random_uuid(),
  date        date not null,
  course      text not null,
  start_time  time not null,
  end_time    time not null,
  note        text,
  tracker_only boolean not null default false,
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint extra_classes_course_valid
    check (course = btrim(course) and char_length(course) between 1 and 80
      and position(chr(13) in course) = 0 and position(chr(10) in course) = 0),
  constraint extra_classes_minute_precision
    check (start_time = date_trunc('minute', start_time) and end_time = date_trunc('minute', end_time)),
  constraint extra_classes_end_after_start
    check (end_time > start_time),
  constraint extra_classes_note_valid
    check (note is null or (note = btrim(note) and char_length(note) <= 200)),
  constraint extra_classes_unique_slot
    unique (date, course, start_time)
);

create index extra_classes_date_idx on public.extra_classes (date);

alter table public.extra_classes enable row level security;

-- Public readers get schedule columns only; audit metadata remains private.
revoke all on public.extra_classes from public, anon, authenticated;
grant select (id, date, course, start_time, end_time, note, tracker_only)
  on public.extra_classes to anon, authenticated;

create policy extra_classes_public_select on public.extra_classes
  for select to anon, authenticated
  using (true);

-- Every write goes through this RPC. Validation happens after normalization so
-- the stored values always match session IDs and the table's size limits.
create function public.add_extra_class(
  p_date date,
  p_course text,
  p_start_time time,
  p_end_time time,
  p_note text,
  p_tracker_only boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_course text := btrim(p_course);
  v_note text := nullif(btrim(p_note), '');
  v_id uuid;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'cr'
  ) then
    raise exception 'only a CR can add an extra class'
      using errcode = '42501';
  end if;

  if p_date is null
     or p_start_time is null
     or p_end_time is null
     or v_course is null
     or char_length(v_course) not between 1 and 80
     or position(chr(13) in v_course) > 0
     or position(chr(10) in v_course) > 0
     or (v_note is not null and char_length(v_note) > 200)
     or p_start_time <> date_trunc('minute', p_start_time)
     or p_end_time <> date_trunc('minute', p_end_time)
     or p_end_time <= p_start_time then
    raise exception 'invalid extra class details'
      using errcode = '22023';
  end if;

  insert into public.extra_classes (
    date,
    course,
    start_time,
    end_time,
    note,
    tracker_only,
    created_by
  ) values (
    p_date,
    v_course,
    p_start_time,
    p_end_time,
    v_note,
    coalesce(p_tracker_only, false),
    auth.uid()
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.add_extra_class(date, text, time, time, text, boolean)
  from public, anon, authenticated;
grant execute on function public.add_extra_class(date, text, time, time, text, boolean)
  to authenticated;

-- Any current CR may remove any extra class. Missing IDs are a no-op so the
-- operation is idempotent; there is deliberately no ownership restriction.
create function public.delete_extra_class(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'cr'
  ) then
    raise exception 'only a CR can delete an extra class'
      using errcode = '42501';
  end if;

  delete from public.extra_classes where id = p_id;
end;
$$;

revoke all on function public.delete_extra_class(uuid)
  from public, anon, authenticated;
grant execute on function public.delete_extra_class(uuid)
  to authenticated;
