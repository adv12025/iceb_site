-- ============================================================================
-- 0007: CR-editable assessment subject selection and per-subject maxima
-- ============================================================================

-- The active CR editor can inspect every seeded/current subject, including an
-- inactive subject whose raw marks and previous maximum must remain available
-- for later reactivation. No profile, auth, or submission data is returned.
create function public.get_assessment_config(p_assessment text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_config jsonb;
begin
  if v_uid is null or not exists (
    select 1
    from public.profiles
    where id = v_uid and role = 'cr' and is_active
  ) then
    raise exception 'only an active CR can read the assessment editor config'
      using errcode = '42501';
  end if;

  if p_assessment is null or p_assessment not in ('CT1', 'CT2') then
    raise exception 'assessment must be CT1 or CT2'
      using errcode = '22023';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'assessment', course.assessment,
        'course', course.course,
        'max_score', course.max_score,
        'is_active', course.is_active,
        'display_order', course.display_order
      )
      order by course.display_order, course.course
    ),
    '[]'::jsonb
  ) into v_config
  from public.assessment_courses as course
  where course.assessment = p_assessment;

  return v_config;
end;
$$;

revoke all on function public.get_assessment_config(text)
  from public, anon, authenticated;
grant execute on function public.get_assessment_config(text) to authenticated;

-- Replace one stage's selected subject list as a single validated operation.
-- The exclusive window lock excludes both concurrent editors and submissions:
-- an in-flight submission finishes first; a later submission sees the closed
-- window and the new subject requirements. Deactivation only flips a flag, so
-- raw assessment_marks rows remain intact and reusable on reactivation.
create function public.update_assessment_courses(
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

  -- Validate the complete JSON value before the first UPDATE. In particular,
  -- jsonb_object_keys is only called after a separate check proves every array
  -- element is an object, so malformed elements cannot bypass atomic rollback.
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

  -- Selected entries come first in caller-supplied order. Every unselected row
  -- follows in its previous order with its maximum unchanged. The join keys
  -- are unique, so each canonical row is updated exactly once.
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
end;
$$;

revoke all on function public.update_assessment_courses(text, jsonb)
  from public, anon, authenticated;
grant execute on function public.update_assessment_courses(text, jsonb)
  to authenticated;
