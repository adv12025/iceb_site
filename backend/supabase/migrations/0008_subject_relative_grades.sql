-- ============================================================================
-- 0008: private, subject-wise relative assessment grades
-- ============================================================================

-- Every active subject is an independent class. For ALL, equally named active
-- subjects in CT1 and CT2 form one two-stage class; a subject active in only one
-- stage (currently Energy and Environmental Engineering in CT2) uses that stage
-- alone. Consequently this never ranks a student's total across subjects.
create function public.get_my_subject_grades(p_assessment text)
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
    select assessment, course, max_score
    from public.assessment_courses
    where is_active
      and (p_assessment = 'ALL' or assessment = p_assessment)
  ),
  subjects as materialized (
    select course,
           count(*)::integer as required_stages,
           sum(max_score) as maximum
    from requirements
    group by course
  ),
  -- An inner mark join establishes completion without requiring marks in any
  -- unrelated course. The primary key makes each required stage contribute at
  -- most once, and inactive/deactivated subjects never enter this aggregate.
  completed_scores as materialized (
    select profile.id as user_id,
           subject.course,
           sum(mark.score) as score
    from subjects as subject
    join requirements as required on required.course = subject.course
    join public.assessment_marks as mark
      on mark.assessment = required.assessment
     and mark.course = required.course
    join public.profiles as profile
      on profile.id = mark.user_id and profile.is_active
    group by profile.id, subject.course, subject.required_stages
    having count(*) = subject.required_stages
  ),
  ranked as (
    select user_id,
           course,
           score,
           rank() over (partition by course order by score desc)::integer as position
    from completed_scores
  ),
  class_stats as (
    select course,
           count(*)::integer as student_count,
           round(avg(score), 2) as class_average
    from completed_scores
    group by course
  ),
  subject_rows as (
    select subject.course,
           jsonb_build_object(
             'assessment', p_assessment,
             'course', subject.course,
             'score', own.score,
             'maximum', subject.maximum,
             'percentage', case
               when own.position is not null then
                 round(own.score / nullif(subject.maximum, 0::numeric) * 100, 2)
             end,
             'studentCount', coalesce(stats.student_count, 0),
             'classAverage', stats.class_average,
             'rank', own.position,
             'tiedWithYou', case
               when own.position is not null then
                 (select count(*)::integer
                  from completed_scores as peer
                  where peer.course = subject.course
                    and peer.score = own.score)
             end,
             'othersWithScore', case
               when own.position is not null then
                 (select count(*)::integer
                  from completed_scores as peer
                  where peer.course = subject.course
                    and peer.score = own.score) - 1
             end,
             'grade', case
               when own.position is null then null
               when own.position <= ceil(coalesce(stats.student_count, 0) * 0.10) then 'S'
               when own.position <= ceil(coalesce(stats.student_count, 0) * 0.30) then 'A'
               when own.position <= ceil(coalesce(stats.student_count, 0) * 0.60) then 'B'
               when own.position <= stats.student_count then 'C'
               else 'D'
             end
           ) as value
    from subjects as subject
    left join class_stats as stats on stats.course = subject.course
    left join ranked as own
      on own.course = subject.course and own.user_id = v_uid
  ),
  open_state as (
    select coalesce((
      select count(*) = case when p_assessment = 'ALL' then 2 else 1 end
             and bool_and(is_open)
      from public.assessment_windows
      where p_assessment = 'ALL' or assessment = p_assessment
    ), false) as is_open
  )
  select jsonb_build_object(
    'assessment', p_assessment,
    'isOpen', open_state.is_open,
    'subjects', coalesce((
      select jsonb_agg(value order by p_assessment, course)
      from subject_rows
    ), '[]'::jsonb)
  ) into v_result
  from open_state;

  return v_result;
end;
$$;

revoke all on function public.get_my_subject_grades(text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_my_subject_grades(text) to authenticated;
