-- ============================================================================
-- 0006: private CT1/CT2 assessment submissions and rank-safe own results
-- ============================================================================

-- An inactive profile remains available for account administration, but cannot
-- participate in assessment submissions or any assessment class aggregate.
alter table public.profiles
  add column if not exists is_active boolean not null default true;

-- Column privileges supplement the existing own-profile RLS policy: a student
-- may still edit only display_name. Only the table owner / service role may
-- activate or deactivate an account.
revoke update (is_active) on public.profiles from public, anon, authenticated;
grant select on public.profiles to service_role;
grant update (is_active) on public.profiles to service_role;

-- Exact known discontinued account: roll no. 107125028. No other roll number is
-- matched by this backfill; newly created profiles continue to default active.
update public.profiles
set is_active = false
where roll_no = '107125028';

-- ----------------------------------------------------------------------------
-- CR-controlled assessment windows. Only the two public configuration columns
-- are exposed to authenticated users; audit fields and every direct write stay
-- private.
-- ----------------------------------------------------------------------------
create table public.assessment_windows (
  assessment text primary key check (assessment in ('CT1', 'CT2')),
  is_open boolean not null default false,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.assessment_windows (assessment)
values ('CT1'), ('CT2');

alter table public.assessment_windows enable row level security;
revoke all on public.assessment_windows from public, anon, authenticated, service_role;
grant select (assessment, is_open) on public.assessment_windows to authenticated;
grant select, insert, update, delete on public.assessment_windows to service_role;

create policy assessment_windows_authenticated_select on public.assessment_windows
  for select to authenticated
  using (true);

create function public.set_assessment_open(
  p_assessment text,
  p_open boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles
    where id = auth.uid() and role = 'cr' and is_active
  ) then
    raise exception 'only an active CR can change an assessment window'
      using errcode = '42501';
  end if;

  if p_assessment is null
     or p_assessment not in ('CT1', 'CT2')
     or p_open is null then
    raise exception 'invalid assessment window'
      using errcode = '22023';
  end if;

  update public.assessment_windows
  set is_open = p_open,
      updated_by = auth.uid(),
      updated_at = clock_timestamp()
  where assessment = p_assessment;
end;
$$;

revoke all on function public.set_assessment_open(text, boolean)
  from public, anon, authenticated;
grant execute on function public.set_assessment_open(text, boolean) to authenticated;

-- ----------------------------------------------------------------------------
-- Required subjects and maxima are public configuration for signed-in users.
-- CT1 requires five subjects (110 marks); CT2 requires six (160 marks).
-- The CT2-only environmental subject is 50 marks, which yields 110+50=160
-- for CT2 and 270 across both stages.
-- ----------------------------------------------------------------------------
create table public.assessment_courses (
  assessment text not null
    references public.assessment_windows (assessment) on update cascade,
  course text not null,
  max_score numeric not null check (max_score > 0),
  is_active boolean not null default true,
  display_order integer not null check (display_order > 0),
  primary key (assessment, course),
  constraint assessment_courses_assessment_valid
    check (assessment in ('CT1', 'CT2')),
  constraint assessment_courses_course_valid
    check (course = btrim(course) and char_length(course) between 1 and 80
      and position(chr(13) in course) = 0 and position(chr(10) in course) = 0)
);

insert into public.assessment_courses
  (assessment, course, max_score, display_order)
values
  ('CT1', 'Linear Algebra & Calculus', 20, 1),
  ('CT1', 'Physics', 20, 2),
  ('CT1', 'Basics of Civil Engineering', 20, 3),
  ('CT1', 'Basics of Mechanical Engineering', 20, 4),
  ('CT1', 'Introduction to Computer Programming', 30, 5),
  ('CT2', 'Linear Algebra & Calculus', 20, 1),
  ('CT2', 'Physics', 20, 2),
  ('CT2', 'Basics of Civil Engineering', 20, 3),
  ('CT2', 'Basics of Mechanical Engineering', 20, 4),
  ('CT2', 'Introduction to Computer Programming', 30, 5),
  ('CT2', 'Energy and Environmental Engineering', 50, 6);

alter table public.assessment_courses enable row level security;
revoke all on public.assessment_courses from public, anon, authenticated, service_role;
grant select on public.assessment_courses to authenticated;
grant select, insert, update, delete on public.assessment_courses to service_role;

create policy assessment_courses_authenticated_select on public.assessment_courses
  for select to authenticated
  using (true);

-- ----------------------------------------------------------------------------
-- Raw assessment marks. Authenticated users can SELECT only their own rows,
-- including a CR; all inserts and corrections go through the RPC below.
-- ----------------------------------------------------------------------------
create table public.assessment_marks (
  user_id uuid not null references auth.users (id) on delete cascade,
  assessment text not null,
  course text not null,
  score numeric not null check (score >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, assessment, course),
  foreign key (assessment, course)
    references public.assessment_courses (assessment, course) on update cascade
);

create index assessment_marks_assessment_course_idx
  on public.assessment_marks (assessment, course);

alter table public.assessment_marks enable row level security;
revoke all on public.assessment_marks from public, anon, authenticated, service_role;
grant select on public.assessment_marks to authenticated;
grant select, insert, update, delete on public.assessment_marks to service_role;

create policy assessment_marks_select_own on public.assessment_marks
  for select to authenticated
  using (user_id = auth.uid());

-- Validate the entire object before issuing one upsert. Any exception therefore
-- leaves every prior subject row untouched. The row share lock makes closing a
-- window wait for an in-flight submission rather than racing its open check.
create function public.submit_assessment_marks(
  p_assessment text,
  p_marks jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_open boolean;
begin
  if v_uid is null or not exists (
    select 1 from public.profiles where id = v_uid and is_active
  ) then
    raise exception 'an active signed-in profile is required'
      using errcode = '42501';
  end if;

  if p_assessment is null or p_assessment not in ('CT1', 'CT2') then
    raise exception 'assessment must be CT1 or CT2'
      using errcode = '22023';
  end if;

  select is_open into v_is_open
  from public.assessment_windows
  where assessment = p_assessment
  for share;

  if v_is_open is not true then
    raise exception 'assessment submissions are closed'
      using errcode = '42501';
  end if;

  if p_marks is null or jsonb_typeof(p_marks) <> 'object' then
    raise exception 'marks must be a complete subject object'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.assessment_courses as required
    where required.assessment = p_assessment
      and required.is_active
      and not p_marks ? required.course
  ) or exists (
    select 1
    from jsonb_object_keys(p_marks) as supplied (course)
    where not exists (
      select 1
      from public.assessment_courses as required
      where required.assessment = p_assessment
        and required.is_active
        and required.course = supplied.course
    )
  ) then
    raise exception 'marks must contain exactly the required subjects'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_each(p_marks) as entry (course, value)
    join public.assessment_courses as required
      on required.assessment = p_assessment
     and required.is_active
     and required.course = entry.course
    where jsonb_typeof(entry.value) is distinct from 'number'
  ) then
    raise exception 'every subject score must be numeric'
      using errcode = '22023';
  end if;

  begin
    if exists (
      select 1
      from jsonb_each(p_marks) as entry (course, value)
      join public.assessment_courses as required
        on required.assessment = p_assessment
       and required.is_active
       and required.course = entry.course
      where (entry.value #>> '{}')::numeric < 0
         or (entry.value #>> '{}')::numeric > required.max_score
    ) then
      raise exception 'subject score is outside its allowed range'
        using errcode = '22023';
    end if;
  exception
    when numeric_value_out_of_range or invalid_text_representation then
      raise exception 'subject score is outside its allowed range'
        using errcode = '22023';
  end;

  insert into public.assessment_marks (
    user_id,
    assessment,
    course,
    score,
    updated_at
  )
  select
    v_uid,
    p_assessment,
    entry.course,
    (entry.value #>> '{}')::numeric,
    clock_timestamp()
  from jsonb_each(p_marks) as entry (course, value)
  on conflict (user_id, assessment, course) do update
    set score = excluded.score,
        updated_at = clock_timestamp();
end;
$$;

revoke all on function public.submit_assessment_marks(text, jsonb)
  from public, anon, authenticated;
grant execute on function public.submit_assessment_marks(text, jsonb) to authenticated;

-- One data CTE produces a stable, internally consistent result. Raw rows enter
-- only the caller's own marks array; other users contribute solely completion
-- counts, exact-total rank/tie counts, and the class average.
create function public.get_my_assessment_result(p_assessment text)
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
    select 1 from public.profiles where id = v_uid and is_active
  ) then
    raise exception 'an active signed-in profile is required'
      using errcode = '42501';
  end if;

  if p_assessment is null or p_assessment not in ('CT1', 'CT2', 'ALL') then
    raise exception 'assessment must be CT1, CT2, or ALL'
      using errcode = '22023';
  end if;

  with
  requirements as materialized (
    select assessment, course, max_score, display_order
    from public.assessment_courses
    where (p_assessment = 'ALL' or assessment = p_assessment)
      and is_active
  ),
  config as (
    select count(*)::integer as required_courses,
           coalesce(sum(max_score), 0::numeric) as maximum
    from requirements
  ),
  open_state as (
    select coalesce((
      select count(*) = case when p_assessment = 'ALL' then 2 else 1 end
             and bool_and(is_open)
      from public.assessment_windows
      where p_assessment = 'ALL' or assessment = p_assessment
    ), false) as is_open
  ),
  own as materialized (
    select count(mark.assessment)::integer as submitted_courses,
           coalesce(sum(mark.score), 0::numeric) as total
    from requirements as required
    left join public.assessment_marks as mark
      on mark.assessment = required.assessment
     and mark.course = required.course
     and mark.user_id = v_uid
  ),
  active_submissions as (
    select profile.id as user_id,
           count(*)::integer as submitted_courses,
           sum(mark.score) as total
    from public.profiles as profile
    join public.assessment_marks as mark on mark.user_id = profile.id
    join requirements as required
      on required.assessment = mark.assessment
     and required.course = mark.course
    where profile.is_active
    group by profile.id
  ),
  completed as materialized (
    select submission.user_id, submission.total
    from active_submissions as submission
    cross join config
    where submission.submitted_courses = config.required_courses
  ),
  ranked as (
    select user_id,
           rank() over (order by total desc)::integer as position
    from completed
  ),
  own_with_ties as (
    select own.*,
           case
             when own.submitted_courses = config.required_courses then
               (select count(*)::integer
                from completed
                where completed.total = own.total)
           end as tied_with_you
    from own
    cross join config
  ),
  own_marks as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object('course', required.course, 'score', mark.score)
        order by required.assessment, required.display_order, required.course
      ),
      '[]'::jsonb
    ) as marks
    from requirements as required
    join public.assessment_marks as mark
      on mark.assessment = required.assessment
     and mark.course = required.course
     and mark.user_id = v_uid
  ),
  course_config as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'assessment', required.assessment,
          'course', required.course,
          'max', required.max_score
        )
        order by required.assessment, required.display_order, required.course
      ),
      '[]'::jsonb
    ) as courses
    from requirements as required
  )
  select jsonb_build_object(
    'assessment', p_assessment,
    'isOpen', open_state.is_open,
    'complete', own.submitted_courses = config.required_courses,
    'submittedCourses', own.submitted_courses,
    'requiredCourses', config.required_courses,
    'total', own.total,
    'maximum', config.maximum,
    'percentage', case
      when own.submitted_courses = config.required_courses then
        round(own.total / nullif(config.maximum, 0::numeric) * 100, 2)
    end,
    'classAverage', (select round(avg(total), 2) from completed),
    'studentCount', (select count(*)::integer from completed),
    'rank', (select position from ranked where ranked.user_id = v_uid),
    'tiedWithYou', own.tied_with_you,
    'othersWithScore', own.tied_with_you - 1,
    'marks', own_marks.marks,
    'courses', course_config.courses
  ) into v_result
  from config
  cross join open_state
  cross join own_with_ties as own
  cross join own_marks
  cross join course_config;

  return v_result;
end;
$$;

revoke all on function public.get_my_assessment_result(text)
  from public, anon, authenticated;
grant execute on function public.get_my_assessment_result(text) to authenticated;
