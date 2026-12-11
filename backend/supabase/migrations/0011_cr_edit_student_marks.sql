-- ============================================================================
-- 0011: let the CR correct any student's subject mark
--   * CR-only, roll-number targeted, no user UUID crosses the browser boundary
--   * works even while that subject window is closed (corrections, not entry)
--   * null score removes the saved mark for that subject/exam
-- ============================================================================

create function public.set_student_mark(
  p_roll_no text,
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
  v_target uuid;
  v_max numeric;
  v_roll text;
begin
  if v_uid is null or not exists (
    select 1
    from public.profiles
    where id = v_uid and role = 'cr' and is_active
  ) then
    raise exception 'only an active CR can edit a student mark'
      using errcode = '42501';
  end if;

  if p_assessment is null
     or p_assessment not in ('CT1', 'CT2')
     or p_course is null then
    raise exception 'assessment must be CT1 or CT2 and a subject is required'
      using errcode = '22023';
  end if;

  v_roll := btrim(coalesce(p_roll_no, ''));

  if v_roll = '' or char_length(v_roll) > 40 then
    raise exception 'a valid roll number is required'
      using errcode = '22023';
  end if;

  select id into v_target
  from public.profiles
  where roll_no = v_roll
    and is_active;

  if v_target is null then
    raise exception 'no active student has that roll number'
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

  if p_score is null then
    delete from public.assessment_marks
    where user_id = v_target
      and assessment = p_assessment
      and course = p_course;
    return;
  end if;

  if p_score < 0 or p_score > v_max then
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
  values (v_target, p_assessment, p_course, p_score, clock_timestamp())
  on conflict (user_id, assessment, course) do update
    set score = excluded.score,
        updated_at = clock_timestamp();
end;
$$;

revoke all on function public.set_student_mark(text, text, text, numeric)
  from public, anon, authenticated;
grant execute on function public.set_student_mark(text, text, text, numeric)
  to authenticated;
