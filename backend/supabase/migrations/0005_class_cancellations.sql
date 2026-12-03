-- ============================================================================
-- 0005: CR-managed class cancellations and whole-day holidays
-- ============================================================================
-- A course of '*' cancels the whole day; every other value identifies one
-- course. Public readers receive schedule fields only, not audit metadata.

create table public.class_cancellations (
  id          uuid primary key default gen_random_uuid(),
  date        date not null,
  course      text not null,
  note        text,
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint class_cancellations_course_valid
    check (course = btrim(course) and char_length(course) between 1 and 80
      and position(chr(13) in course) = 0 and position(chr(10) in course) = 0),
  constraint class_cancellations_note_valid
    check (note is null or (note = btrim(note) and char_length(note) <= 200)),
  constraint class_cancellations_unique_date_course
    unique (date, course)
);

create index class_cancellations_date_idx on public.class_cancellations (date);

alter table public.class_cancellations enable row level security;

-- The schedule projection is public, while creator and timestamp stay private.
revoke all on public.class_cancellations from public, anon, authenticated;
grant select (id, date, course, note)
  on public.class_cancellations to anon, authenticated;

create policy class_cancellations_public_select on public.class_cancellations
  for select to anon, authenticated
  using (true);

-- NULL and blank course input both declare a whole-day holiday. Authorization
-- deliberately precedes normalization and validation so non-CRs cannot probe it.
create function public.declare_class_cancellation(
  p_date date,
  p_course text,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_course text;
  v_note text;
  v_id uuid;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'cr'
  ) then
    raise exception 'only a CR can declare a class cancellation'
      using errcode = '42501';
  end if;

  v_course := coalesce(nullif(btrim(p_course), ''), '*');
  v_note := nullif(btrim(p_note), '');

  if p_date is null
     or char_length(v_course) not between 1 and 80
     or position(chr(13) in v_course) > 0
     or position(chr(10) in v_course) > 0
     or (v_note is not null and char_length(v_note) > 200) then
    raise exception 'invalid class cancellation details'
      using errcode = '22023';
  end if;

  insert into public.class_cancellations (
    date,
    course,
    note,
    created_by
  ) values (
    p_date,
    v_course,
    v_note,
    auth.uid()
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.declare_class_cancellation(date, text, text)
  from public, anon, authenticated;
grant execute on function public.declare_class_cancellation(date, text, text)
  to authenticated;

-- Any current CR may restore a schedule by removing any declaration. Missing
-- and NULL IDs are no-ops so retries and repeated UI actions are harmless.
create function public.delete_class_cancellation(p_id uuid)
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
    raise exception 'only a CR can delete a class cancellation'
      using errcode = '42501';
  end if;

  delete from public.class_cancellations where id = p_id;
end;
$$;

revoke all on function public.delete_class_cancellation(uuid)
  from public, anon, authenticated;
grant execute on function public.delete_class_cancellation(uuid)
  to authenticated;
