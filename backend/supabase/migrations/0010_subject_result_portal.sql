-- ============================================================================
-- 0010: subject-wise result portal
--   * Energy becomes a CT1 subject too (all six subjects in both stages)
--   * every subject+exam has its own open/closed submission window
--   * students save one subject mark at a time and see live average + median
--   * the CR can inspect every student's marks (roll number only, no names)
-- ============================================================================

-- Energy already exists in CT2; add the matching CT1 row. The 50-mark default
-- can be changed from the admin subject editor at any time.
insert into public.assessment_courses (assessment, course, max_score, display_order)
values ('CT1', 'Energy and Environmental Engineering', 50, 6)
on conflict (assessment, course) do nothing;

-- ----------------------------------------------------------------------------
-- One submission window per subject and exam. The global assessment_windows
-- table is kept only for backwards compatibility with the earlier RPCs; the
-- portal and the admin now read this table.
-- ----------------------------------------------------------------------------
create table public.assessment_subject_windows (
  assessment text not null,
  course text not null,
  is_open boolean not null default false,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (assessment, course),
  foreign key (assessment, course)
    references public.assessment_courses (assessment, course)
    on update cascade on delete cascade
);

insert into public.assessment_subject_windows (assessment, course)
select assessment, course
from public.assessment_courses
on conflict (assessment, course) do nothing;

alter table public.assessment_subject_windows enable row level security;
revoke all on public.assessment_subject_windows from public, anon, authenticated, service_role;
grant select (assessment, course, is_open) on public.assessment_subject_windows to authenticated;
grant select, insert, update, delete on public.assessment_subject_windows to service_role;

create policy assessment_subject_windows_authenticated_select
  on public.assessment_subject_windows
  for select to authenticated
  using (true);

-- ----------------------------------------------------------------------------
-- CR-only toggle for exactly one subject+exam.
-- ----------------------------------------------------------------------------
create function public.set_subject_window(
  p_assessment text,
  p_course text,
  p_open boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (
    select 1
    from public.profiles
    where id = v_uid and role = 'cr' and is_active
  ) then
    raise exception 'only an active CR can change a subject window'
      using errcode = '42501';
  end if;

  if p_assessment is null
     or p_assessment not in ('CT1', 'CT2')
     or p_course is null
     or p_open is null
     or not exists (
       select 1
       from public.assessment_courses
       where assessment = p_assessment and course = p_course
     ) then
    raise exception 'invalid subject window'
      using errcode = '22023';
  end if;

  insert into public.assessment_subject_windows (
    assessment,
    course,
    is_open,
    updated_by,
    updated_at
  )
  values (p_assessment, p_course, p_open, v_uid, clock_timestamp())
  on conflict (assessment, course) do update
    set is_open = excluded.is_open,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at;
end;
$$;

revoke all on function public.set_subject_window(text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.set_subject_window(text, text, boolean) to authenticated;

-- ----------------------------------------------------------------------------
-- Save one subject/exam mark. Closing that subject window blocks only this
-- subject; other open subjects remain editable.
-- ----------------------------------------------------------------------------
create function public.submit_subject_mark(
  p_assessment text,
  p_course text,
  p_score numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_max numeric;
  v_is_open boolean;
begin
  if v_uid is null or not exists (
    select 1 from public.profiles where id = v_uid and is_active
  ) then
    raise exception 'an active signed-in profile is required'
      using errcode = '42501';
  end if;

  if p_assessment is null
     or p_assessment not in ('CT1', 'CT2')
     or p_course is null then
    raise exception 'assessment must be CT1 or CT2 and a subject is required'
      using errcode = '22023';
  end if;

  select max_score into v_max
  from public.assessment_courses
  where assessment = p_assessment
    and course = p_course
    and is_active;

  if v_max is null then
    raise exception 'this subject is not active in the selected assessment'
      using errcode = '22023';
  end if;

  select is_open into v_is_open
  from public.assessment_subject_windows
  where assessment = p_assessment
    and course = p_course
  for share;

  if v_is_open is not true then
    raise exception 'subject submissions are closed'
      using errcode = '42501';
  end if;

  if p_score is null
     or p_score < 0
     or p_score > v_max then
    raise exception 'subject score is outside its allowed range'
      using errcode = '22023';
  end if;

  insert into public.assessment_marks (
    user_id,
    assessment,
    course,
    score,
    updated_at
  )
  values (v_uid, p_assessment, p_course, p_score, clock_timestamp())
  on conflict (user_id, assessment, course) do update
    set score = excluded.score,
        updated_at = clock_timestamp();
end;
$$;

revoke all on function public.submit_subject_mark(text, text, numeric)
  from public, anon, authenticated;
grant execute on function public.submit_subject_mark(text, text, numeric) to authenticated;

-- ----------------------------------------------------------------------------
-- Student view: six subjects, each with CT1/CT2 rows plus its own total.
-- Class average/median/count always describe submitted marks only, and no
-- rank, grade or other student's raw score is returned.
-- ----------------------------------------------------------------------------
create function public.get_my_result_portal()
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

  with
  config as materialized (
    select course.assessment,
           course.course,
           course.max_score,
           course.display_order,
           coalesce(window_state.is_open, false) as is_open
    from public.assessment_courses as course
    left join public.assessment_subject_windows as window_state
      on window_state.assessment = course.assessment
     and window_state.course = course.course
    where course.is_active
  ),
  course_list as (
    select course, min(display_order) as display_order
    from config
    group by course
  ),
  own as materialized (
    select mark.assessment, mark.course, mark.score
    from public.assessment_marks as mark
    where mark.user_id = v_uid
  ),
  stage_stats as (
    select cfg.assessment,
           cfg.course,
           count(mark.user_id)::integer as student_count,
           round(avg(mark.score), 2) as average,
           round((percentile_cont(0.5) within group (order by mark.score))::numeric, 2) as median
    from config as cfg
    join public.assessment_marks as mark
      on mark.assessment = cfg.assessment
     and mark.course = cfg.course
    join public.profiles as profile
      on profile.id = mark.user_id and profile.is_active
    group by cfg.assessment, cfg.course
  ),
  complete_totals as (
    select grouped.course,
           round(avg(grouped.total), 2) as average,
           round((percentile_cont(0.5) within group (order by grouped.total))::numeric, 2) as median,
           count(*)::integer as student_count
    from (
      select cfg.course, mark.user_id, sum(mark.score) as total
      from config as cfg
      join public.assessment_marks as mark
        on mark.assessment = cfg.assessment
       and mark.course = cfg.course
      join public.profiles as profile
        on profile.id = mark.user_id and profile.is_active
      group by cfg.course, mark.user_id
      having count(*) = (
        select count(*) from config as required where required.course = cfg.course
      )
    ) as grouped
    group by grouped.course
  ),
  own_total as (
    select cfg.course,
           count(own.score)::integer as submitted,
           sum(own.score) as score,
           count(cfg.assessment)::integer as required
    from config as cfg
    left join own
      on own.assessment = cfg.assessment
     and own.course = cfg.course
    group by cfg.course
  ),
  subject_rows as (
    select subject.course,
           jsonb_build_object(
             'course', subject.course,
             'stages', coalesce((
               select jsonb_object_agg(
                 cfg.assessment,
                 jsonb_build_object(
                   'maximum', cfg.max_score,
                   'isOpen', cfg.is_open,
                   'score', own.score,
                   'average', stats.average,
                   'median', stats.median,
                   'studentCount', coalesce(stats.student_count, 0)
                 )
               )
               from config as cfg
               left join own
                 on own.assessment = cfg.assessment
                and own.course = cfg.course
               left join stage_stats as stats
                 on stats.assessment = cfg.assessment
                and stats.course = cfg.course
               where cfg.course = subject.course
             ), '{}'::jsonb),
             'total', jsonb_build_object(
               'maximum', (
                 select sum(cfg.max_score) from config as cfg
                 where cfg.course = subject.course
               ),
               'score', case when total_row.submitted > 0 then total_row.score end,
               'complete', total_row.submitted = total_row.required,
               'average', class_total.average,
               'median', class_total.median,
               'studentCount', coalesce(class_total.student_count, 0)
             )
           ) as value
    from course_list as subject
    join own_total as total_row on total_row.course = subject.course
    left join complete_totals as class_total on class_total.course = subject.course
  )
  select jsonb_build_object(
    'assessment', 'ALL',
    'subjects', coalesce((
      select jsonb_agg(value order by subject.display_order, subject.course)
      from subject_rows
      join course_list as subject using (course)
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.get_my_result_portal()
  from public, anon, authenticated;
grant execute on function public.get_my_result_portal() to authenticated;

-- ----------------------------------------------------------------------------
-- CR-only marks table. Returns one row per active account, with the roll
-- number and only active subject marks. No names, emails or auth IDs.
-- ----------------------------------------------------------------------------
create function public.get_all_assessment_marks()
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
    where id = v_uid and role = 'cr' and is_active
  ) then
    raise exception 'only an active CR can read all assessment marks'
      using errcode = '42501';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'rollNo', profile.roll_no,
        'marks', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'assessment', mark.assessment,
              'course', mark.course,
              'score', mark.score
            )
            order by mark.assessment, course.display_order, mark.course
          )
          from public.assessment_marks as mark
          join public.assessment_courses as course
            on course.assessment = mark.assessment
           and course.course = mark.course
           and course.is_active
          where mark.user_id = profile.id
        ), '[]'::jsonb)
      )
      order by profile.roll_no
    ),
    '[]'::jsonb
  ) into v_result
  from public.profiles as profile
  where profile.is_active;

  return v_result;
end;
$$;

revoke all on function public.get_all_assessment_marks()
  from public, anon, authenticated;
grant execute on function public.get_all_assessment_marks() to authenticated;

-- ----------------------------------------------------------------------------
-- Saving a subject configuration still closes editing for that stage; now it
-- closes every per-subject window instead of only the legacy global flag.
-- ----------------------------------------------------------------------------
create or replace function public.update_assessment_courses(
  p_assessment text,
  p_courses jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_locked_assessment text;
  v_course_count integer;
  v_selected_count integer;
begin
  if v_uid is null or not exists (
    select 1
    from public.profiles
    where id = v_uid and role = 'cr' and is_active
  ) then
    raise exception 'only an active CR can change assessment subjects'
      using errcode = '42501';
  end if;

  if p_assessment is null or p_assessment not in ('CT1', 'CT2') then
    raise exception 'assessment must be CT1 or CT2'
      using errcode = '22023';
  end if;

  select assessment into v_locked_assessment
  from public.assessment_windows
  where assessment = p_assessment
  for update;

  if v_locked_assessment is null then
    raise exception 'assessment window is missing'
      using errcode = '22023';
  end if;

  select count(*)::integer into v_course_count
  from public.assessment_courses
  where assessment = p_assessment;

  if v_course_count = 0 or v_course_count > 6 then
    raise exception 'assessment has an invalid canonical subject set'
      using errcode = '22023';
  end if;

  if p_courses is null
     or jsonb_typeof(p_courses) is distinct from 'array'
     or jsonb_array_length(p_courses) = 0
     or jsonb_array_length(p_courses) > v_course_count then
    raise exception 'courses must be a nonempty array of canonical subjects'
      using errcode = '22023';
  end if;

  v_selected_count := jsonb_array_length(p_courses);

  if exists (
    select 1
    from jsonb_array_elements(p_courses) as supplied (value)
    where jsonb_typeof(supplied.value) is distinct from 'object'
  ) then
    raise exception 'every course entry must be an object'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_courses) as supplied (value)
    where not supplied.value ? 'course'
       or not supplied.value ? 'max_score'
       or (select count(*) from jsonb_object_keys(supplied.value)) <> 2
  ) then
    raise exception 'course entries must contain exactly course and max_score'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_courses) as supplied (value)
    where jsonb_typeof(supplied.value -> 'course') is distinct from 'string'
       or jsonb_typeof(supplied.value -> 'max_score') is distinct from 'number'
  ) then
    raise exception 'course must be a string and max_score must be numeric'
      using errcode = '22023';
  end if;

  begin
    if exists (
      select 1
      from (
        select ((supplied.value -> 'max_score') #>> '{}')::numeric as maximum
        from jsonb_array_elements(p_courses) as supplied (value)
      ) as parsed
      where parsed.maximum <= 0
         or parsed.maximum > 1000
         or lower(parsed.maximum::text) in ('nan', 'infinity', '+infinity', '-infinity')
    ) then
      raise exception 'max_score must be finite, greater than zero, and at most 1000'
        using errcode = '22023';
    end if;
  exception
    when numeric_value_out_of_range or invalid_text_representation then
      raise exception 'max_score must be finite, greater than zero, and at most 1000'
        using errcode = '22023';
  end;

  if (select count(distinct supplied.value ->> 'course')
      from jsonb_array_elements(p_courses) as supplied (value)) <> v_selected_count
     or exists (
       select 1
       from jsonb_array_elements(p_courses) as supplied (value)
       where not exists (
         select 1
         from public.assessment_courses as canonical
         where canonical.assessment = p_assessment
           and canonical.course = supplied.value ->> 'course'
       )
     ) then
    raise exception 'courses must be unique canonical subjects for this assessment'
      using errcode = '22023';
  end if;

  with selected as (
    select supplied.value ->> 'course' as course,
           ((supplied.value -> 'max_score') #>> '{}')::numeric as max_score,
           supplied.position::integer as display_order
    from jsonb_array_elements(p_courses) with ordinality as supplied (value, position)
  ),
  selected_total as (
    select count(*)::integer as amount from selected
  ),
  reordered as (
    select selected.course,
           selected.max_score,
           true as is_active,
           selected.display_order
    from selected
    union all
    select current.course,
           current.max_score,
           false as is_active,
           (selected_total.amount + row_number() over (
             order by current.display_order, current.course
           ))::integer as display_order
    from public.assessment_courses as current
    cross join selected_total
    where current.assessment = p_assessment
      and not exists (
        select 1 from selected where selected.course = current.course
      )
  )
  update public.assessment_courses as target
  set max_score = reordered.max_score,
      is_active = reordered.is_active,
      display_order = reordered.display_order
  from reordered
  where target.assessment = p_assessment
    and target.course = reordered.course;

  update public.assessment_windows
  set is_open = false,
      updated_by = v_uid,
      updated_at = clock_timestamp()
  where assessment = p_assessment;

  update public.assessment_subject_windows
  set is_open = false,
      updated_by = v_uid,
      updated_at = clock_timestamp()
  where assessment = p_assessment;
end;
$$;

revoke all on function public.update_assessment_courses(text, jsonb)
  from public, anon, authenticated;
grant execute on function public.update_assessment_courses(text, jsonb)
  to authenticated;
