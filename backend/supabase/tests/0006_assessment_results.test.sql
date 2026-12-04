-- Tests for 0006_assessment_results.sql. Independent fixtures and helpers in one
-- transaction: every account, mark, role switch, and temporary assertion table is
-- rolled back at the end.

begin;

create schema t6;
grant usage on schema t6 to anon, authenticated, service_role;

create function t6.eq(label text, got text, want text) returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'FAIL %: got [%] expected [%]', label, got, want;
  end if;
  raise notice 'PASS  %', label;
end $$;

create function t6.blocked(label text, stmt text, want_state text default null) returns void language plpgsql as $$
declare ran boolean := false; st text; msg text;
begin
  begin
    execute stmt;
    ran := true;
  exception when others then
    st := sqlstate; msg := sqlerrm;
  end;
  if ran then raise exception 'FAIL %: this should have been refused but it worked', label; end if;
  if want_state is not null and st <> want_state then
    raise exception 'FAIL %: refused, but with code % (%), expected %', label, st, msg, want_state;
  end if;
  raise notice 'PASS  % (refused: %)', label, msg;
end $$;

create function t6.rows(stmt text) returns int language plpgsql as $$
declare n int;
begin execute stmt; get diagnostics n = row_count; return n; end $$;

create function t6.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  execute 'set local role authenticated';
end $$;

create function t6.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
end $$;

create function t6.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role service_role';
end $$;

-- Build a valid complete object with an exact total. Greedy subject allocation
-- keeps every score between zero and that subject's configured maximum.
create function t6.payload(p_assessment text, p_total numeric)
returns jsonb language plpgsql as $$
declare
  subject record;
  remaining numeric := p_total;
  value numeric;
  result jsonb := '{}'::jsonb;
begin
  if p_total is null or p_total < 0 then
    raise exception 'invalid test total %', p_total;
  end if;
  for subject in
    select course, max_score
    from public.assessment_courses
    where assessment = p_assessment and is_active
    order by display_order
  loop
    value := least(greatest(remaining, 0::numeric), subject.max_score);
    result := jsonb_set(result, array[subject.course], to_jsonb(value), true);
    remaining := remaining - value;
  end loop;
  if remaining <> 0 or not exists (
    select 1 from public.assessment_courses where assessment = p_assessment and is_active
  ) then
    raise exception 'test total % exceeds the configured maximum', p_total;
  end if;
  return result;
end $$;

-- CR is also an eligible student. D has an active but deliberately incomplete
-- high-scoring CT1 submission. Exact discontinued roll 107125028 has full marks
-- in both stages, but is inactive and must never affect a class aggregate.
insert into auth.users (id, email, encrypted_password) values
  ('cccccccc-0000-0000-0000-000000000061', '107125000@iceb.local', 'hash-cr-6'),
  ('aaaaaaaa-0000-0000-0000-000000000061', '107125001@iceb.local', 'hash-a-6'),
  ('bbbbbbbb-0000-0000-0000-000000000062', '107125002@iceb.local', 'hash-b-6'),
  ('dddddddd-0000-0000-0000-000000000063', '107125003@iceb.local', 'hash-c-6'),
  ('eeeeeeee-0000-0000-0000-000000000064', '107125004@iceb.local', 'hash-d-6'),
  ('28282828-0000-0000-0000-000000000028', '107125028@iceb.local', 'hash-discontinued-6'),
  ('ffffffff-0000-0000-0000-000000000065', '107125005@iceb.local', 'hash-no-profile-6');

insert into public.profiles (id, roll_no, role, is_active) values
  ('cccccccc-0000-0000-0000-000000000061', '107125000', 'cr', true),
  ('aaaaaaaa-0000-0000-0000-000000000061', '107125001', 'student', true),
  ('bbbbbbbb-0000-0000-0000-000000000062', '107125002', 'student', true),
  ('dddddddd-0000-0000-0000-000000000063', '107125003', 'student', true),
  ('eeeeeeee-0000-0000-0000-000000000064', '107125004', 'student', true),
  ('28282828-0000-0000-0000-000000000028', '107125028', 'student', false);

insert into public.assessment_marks (user_id, assessment, course, score)
select 'eeeeeeee-0000-0000-0000-000000000064', assessment, course, max_score
from public.assessment_courses
where assessment = 'CT1' and display_order <= 4;

insert into public.assessment_marks (user_id, assessment, course, score)
select '28282828-0000-0000-0000-000000000028', assessment, course, max_score
from public.assessment_courses;

-- ================================================================ schema, seeds, and constraints
select t6.eq('ordinary profiles default active',
  (select count(*)::text from public.profiles where is_active), '5');
select t6.eq('exact discontinued roll 107125028 is inactive',
  (select is_active::text from public.profiles where roll_no = '107125028'), 'false');
select t6.eq('both assessment windows seed closed',
  (select count(*)::text from public.assessment_windows where not is_open), '2');
select t6.eq('window timestamps seed and audit creator starts null',
  (select count(*)::text from public.assessment_windows
   where updated_at is not null and updated_by is null), '2');
select t6.eq('all eleven course configs start active', (select count(*)::text
  from public.assessment_courses where is_active), '11');
select t6.eq('CT1 requires exactly five subjects', (select count(*)::text
  from public.assessment_courses where assessment = 'CT1'), '5');
select t6.eq('CT2 requires exactly six subjects', (select count(*)::text
  from public.assessment_courses where assessment = 'CT2'), '6');
select t6.eq('CT1 configured maximum is 110', (select sum(max_score)::text
  from public.assessment_courses where assessment = 'CT1'), '110');
select t6.eq('CT2 configured maximum is 160', (select sum(max_score)::text
  from public.assessment_courses where assessment = 'CT2'), '160');
select t6.eq('combined configured maximum is 270', (select sum(max_score)::text
  from public.assessment_courses), '270');
select t6.eq('CT2 environmental maximum is the required 50',
  (select max_score::text from public.assessment_courses
   where assessment = 'CT2' and course = 'Energy and Environmental Engineering'), '50');
select t6.blocked('assessment/course pair is unique',
  $$insert into public.assessment_courses(assessment, course, max_score, display_order)
    values ('CT1', 'Physics', 20, 7)$$, '23505');
select t6.blocked('assessment name is restricted to CT1 and CT2',
  $$insert into public.assessment_windows(assessment) values ('MIDSEM')$$, '23514');
select t6.blocked('raw score cannot be negative',
  $$insert into public.assessment_marks(user_id, assessment, course, score)
    values ('aaaaaaaa-0000-0000-0000-000000000061', 'CT1', 'Physics', -1)$$, '23514');
select t6.blocked('raw subject must reference configured assessment/course pair',
  $$insert into public.assessment_marks(user_id, assessment, course, score)
    values ('aaaaaaaa-0000-0000-0000-000000000061', 'CT1', 'Not A Subject', 1)$$, '23503');

-- ================================================================ public config and window privileges
select t6.as_anon();
select t6.blocked('anonymous cannot read window openness',
  $$select assessment, is_open from public.assessment_windows$$, '42501');
select t6.blocked('anonymous cannot read assessment course config',
  $$select * from public.assessment_courses$$, '42501');
select t6.blocked('anonymous cannot read assessment marks',
  $$select * from public.assessment_marks$$, '42501');
select t6.blocked('anonymous cannot call the window RPC',
  $$select public.set_assessment_open('CT1', true)$$, '42501');
select t6.blocked('anonymous cannot call the submission RPC',
  $$select public.submit_assessment_marks('CT1', '{}'::jsonb)$$, '42501');
select t6.blocked('anonymous cannot call the result RPC',
  $$select public.get_my_assessment_result('CT1')$$, '42501');

reset role;
select t6.as_user('aaaaaaaa-0000-0000-0000-000000000061');
select t6.eq('authenticated users can read both public window states',
  (select count(*)::text from (select assessment, is_open from public.assessment_windows) as visible), '2');
select t6.eq('authenticated users can read all eleven public course rows',
  (select count(*)::text from public.assessment_courses), '11');
select t6.blocked('window wildcard read cannot expose audit fields',
  $$select * from public.assessment_windows$$, '42501');
select t6.blocked('student cannot read window updated_by',
  $$select updated_by from public.assessment_windows$$, '42501');
select t6.blocked('student cannot read window updated_at',
  $$select updated_at from public.assessment_windows$$, '42501');
select t6.blocked('student cannot directly insert a window',
  $$insert into public.assessment_windows(assessment) values ('CT2')$$, '42501');
select t6.blocked('student cannot directly update a window',
  $$update public.assessment_windows set is_open = true$$, '42501');
select t6.blocked('student cannot directly delete a window',
  $$delete from public.assessment_windows$$, '42501');
select t6.blocked('student cannot directly insert course config',
  $$insert into public.assessment_courses(assessment, course, max_score, display_order)
    values ('CT1', 'Extra', 10, 9)$$, '42501');
select t6.blocked('student cannot directly update course config',
  $$update public.assessment_courses set max_score = 1$$, '42501');
select t6.blocked('student cannot directly delete course config',
  $$delete from public.assessment_courses$$, '42501');
select t6.blocked('student cannot deactivate her own profile',
  $$update public.profiles set is_active = false where id = auth.uid()$$, '42501');
select t6.blocked('student cannot open an assessment through the RPC',
  $$select public.set_assessment_open('CT1', true)$$, '42501');
select t6.blocked('student authorization precedes window input validation',
  $$select public.set_assessment_open('INVALID', null)$$, '42501');

-- ================================================================ closed gates and empty result shape
select t6.blocked('CT1 submission is refused while CT1 is closed',
  $$select public.submit_assessment_marks('CT1', t6.payload('CT1', 90))$$, '42501');
select t6.blocked('CT2 submission is independently refused while CT2 is closed',
  $$select public.submit_assessment_marks('CT2', t6.payload('CT2', 120))$$, '42501');

select t6.eq('empty CT1 result has zero of five but still maximum 110',
  (select (j->>'assessment') || ':' || (j->>'isOpen') || ':' || (j->>'complete') || ':' ||
          (j->>'submittedCourses') || ':' || (j->>'requiredCourses') || ':' ||
          (j->>'total') || ':' || (j->>'maximum') || ':' || (j->>'marks')
   from (select public.get_my_assessment_result('CT1') as j) as result),
  'CT1:false:false:0:5:0:110:[]');
select t6.eq('empty CT2 result has zero of six and maximum 160',
  (select (j->>'submittedCourses') || ':' || (j->>'requiredCourses') || ':' ||
          (j->>'total') || ':' || (j->>'maximum')
   from (select public.get_my_assessment_result('CT2') as j) as result),
  '0:6:0:160');
select t6.eq('empty ALL result has zero of eleven and maximum 270',
  (select (j->>'submittedCourses') || ':' || (j->>'requiredCourses') || ':' ||
          (j->>'total') || ':' || (j->>'maximum') || ':' || (j->>'isOpen')
   from (select public.get_my_assessment_result('ALL') as j) as result),
  '0:11:0:270:false');
select t6.eq('zero complete submissions produce null average and zero count',
  (select coalesce(j->>'classAverage', '<null>') || ':' || (j->>'studentCount')
   from (select public.get_my_assessment_result('CT1') as j) as result),
  '<null>:0');
select t6.eq('incomplete own result has no rank, ties, percentage, or others count',
  (select coalesce(j->>'rank', '<null>') || ':' || coalesce(j->>'tiedWithYou', '<null>') || ':' ||
          coalesce(j->>'othersWithScore', '<null>') || ':' || coalesce(j->>'percentage', '<null>')
   from (select public.get_my_assessment_result('CT1') as j) as result),
  '<null>:<null>:<null>:<null>');
select t6.eq('result has exactly the required privacy-safe keys',
  (select string_agg(key, ',' order by key)
   from (select public.get_my_assessment_result('CT1') as j) as result,
        lateral jsonb_object_keys(j) as keys(key)),
  'assessment,classAverage,complete,courses,isOpen,marks,maximum,othersWithScore,percentage,rank,requiredCourses,studentCount,submittedCourses,tiedWithYou,total');
select t6.eq('numeric result fields are JSON numbers rather than strings',
  (select (jsonb_typeof(j->'total') = 'number' and jsonb_typeof(j->'maximum') = 'number'
           and jsonb_typeof(j->'studentCount') = 'number')::text
   from (select public.get_my_assessment_result('CT1') as j) as result), 'true');
select t6.eq('CT1 result courses expose only stage/course/max config',
  (select count(*)::text || ':' || sum((course->>'max')::numeric)::text || ':' || bool_and(
       course->>'assessment' = 'CT1'
       and jsonb_typeof(course->'max') = 'number'
       and (select count(*) from jsonb_object_keys(course)) = 3
       and course ? 'assessment' and course ? 'course' and course ? 'max'
       and not course ? 'user_id' and not course ? 'updated_by')::text
   from (select public.get_my_assessment_result('CT1') as j) as result,
        lateral jsonb_array_elements(j->'courses') as configs(course)), '5:110:true');
select t6.eq('ALL result courses carry both stage labels and combined maxima',
  (select count(*)::text || ':' || count(*) filter (where course->>'assessment' = 'CT1')::text || ':' ||
          count(*) filter (where course->>'assessment' = 'CT2')::text || ':' ||
          sum((course->>'max')::numeric)::text
   from (select public.get_my_assessment_result('ALL') as j) as result,
        lateral jsonb_array_elements(j->'courses') as configs(course)), '11:5:6:270');
select t6.blocked('result rejects an arbitrary assessment target',
  $$select public.get_my_assessment_result('MIDSEM')$$, '22023');
select t6.blocked('result rejects a NULL assessment',
  $$select public.get_my_assessment_result(null::text)$$, '22023');
select t6.blocked('result has no second user-id impersonation parameter',
  $$select public.get_my_assessment_result('CT1', 'bbbbbbbb-0000-0000-0000-000000000062'::uuid)$$, '42883');

reset role;
select t6.as_user('ffffffff-0000-0000-0000-000000000065');
select t6.blocked('signed-in auth user without a profile cannot submit',
  $$select public.submit_assessment_marks('CT1', '{}'::jsonb)$$, '42501');
select t6.blocked('signed-in auth user without a profile cannot read a result',
  $$select public.get_my_assessment_result('CT1')$$, '42501');

reset role;
select t6.as_user('28282828-0000-0000-0000-000000000028');
select t6.blocked('inactive roll 107125028 cannot submit even with complete valid values',
  $$select public.submit_assessment_marks('CT1', t6.payload('CT1', 110))$$, '42501');
select t6.blocked('inactive roll 107125028 cannot obtain a rank',
  $$select public.get_my_assessment_result('ALL')$$, '42501');
select t6.eq('inactive user direct RLS read is still strictly limited to own rows',
  (select count(*)::text from public.assessment_marks), '11');

-- ================================================================ CR-only window activation
reset role;
select t6.as_user('cccccccc-0000-0000-0000-000000000061');
select t6.blocked('CR also cannot deactivate profiles through student grants',
  $$update public.profiles set is_active = false
    where id = 'aaaaaaaa-0000-0000-0000-000000000061'$$, '42501');
select t6.blocked('CR cannot bypass window RPC with direct INSERT',
  $$insert into public.assessment_windows(assessment) values ('CT1')$$, '42501');
select t6.blocked('CR cannot bypass window RPC with direct UPDATE',
  $$update public.assessment_windows set is_open = true$$, '42501');
select t6.blocked('CR cannot bypass window RPC with direct DELETE',
  $$delete from public.assessment_windows$$, '42501');
select t6.blocked('CR also cannot SELECT window audit values',
  $$select updated_by from public.assessment_windows$$, '42501');
select t6.blocked('CR cannot directly insert course config',
  $$insert into public.assessment_courses(assessment, course, max_score, display_order)
    values ('CT1', 'CR Extra', 10, 8)$$, '42501');
select t6.blocked('CR cannot directly edit raw marks',
  $$update public.assessment_marks set score = 1$$, '42501');
select t6.blocked('window RPC rejects an unknown assessment',
  $$select public.set_assessment_open('MIDSEM', true)$$, '22023');
select t6.blocked('window RPC rejects a NULL assessment',
  $$select public.set_assessment_open(null::text, true)$$, '22023');
select t6.blocked('window RPC rejects a NULL open flag',
  $$select public.set_assessment_open('CT1', null)$$, '22023');
select public.set_assessment_open('CT1', true);

reset role;
select t6.eq('CR activation persists CT1 open and private audit creator',
  (select is_open::text || ':' || updated_by::text from public.assessment_windows
   where assessment = 'CT1'),
  'true:cccccccc-0000-0000-0000-000000000061');
select t6.eq('CT1 activation leaves CT2 independently closed',
  (select is_open::text from public.assessment_windows where assessment = 'CT2'), 'false');

-- ================================================================ valid submissions and raw-row ownership
select t6.as_user('aaaaaaaa-0000-0000-0000-000000000061');
select public.submit_assessment_marks('CT1', t6.payload('CT1', 95));
select t6.blocked('CT2 remains closed after another user opens only CT1',
  $$select public.submit_assessment_marks('CT2', t6.payload('CT2', 120))$$, '42501');
select t6.eq('student direct row read cannot target another user',
  (select count(*)::text from public.assessment_marks
   where user_id = 'bbbbbbbb-0000-0000-0000-000000000062'), '0');
select t6.blocked('student cannot directly insert another raw submission row',
  $$insert into public.assessment_marks(user_id, assessment, course, score)
    values (auth.uid(), 'CT1', 'Physics', 20)$$, '42501');
select t6.blocked('student cannot directly update an existing own score',
  $$update public.assessment_marks set score = 0
    where user_id = auth.uid() and assessment = 'CT1'$$, '42501');
select t6.blocked('student cannot directly delete an existing own score',
  $$delete from public.assessment_marks
    where user_id = auth.uid() and assessment = 'CT1'$$, '42501');

reset role;
select t6.as_user('bbbbbbbb-0000-0000-0000-000000000062');
select public.submit_assessment_marks('CT1', t6.payload('CT1', 85));
reset role;
select t6.as_user('dddddddd-0000-0000-0000-000000000063');
select public.submit_assessment_marks('CT1', t6.payload('CT1', 85));
reset role;
select t6.as_user('cccccccc-0000-0000-0000-000000000061');
select public.submit_assessment_marks('CT1', t6.payload('CT1', 70));
select t6.eq('CR is an eligible participant and upserted five own rows',
  (select count(*)::text || ':' || sum(score)::text from public.assessment_marks), '5:70');
select t6.eq('CR direct RLS read cannot see any other participant raw marks',
  (select count(*)::text from public.assessment_marks
   where user_id <> 'cccccccc-0000-0000-0000-000000000061'), '0');

reset role;
select t6.eq('four active complete participants plus partial/inactive fixtures exist',
  (select count(*)::text from public.assessment_marks where assessment = 'CT1'), '29');
select t6.eq('closed and unauthorized attempts created no extra CT2 rows except inactive fixture',
  (select count(*)::text || ':' || bool_and(user_id = '28282828-0000-0000-0000-000000000028')::text
   from public.assessment_marks where assessment = 'CT2'), '6:true');
create temporary table assessment_atomic_before as
select assessment, course, score, updated_at
from public.assessment_marks
where user_id = 'aaaaaaaa-0000-0000-0000-000000000061' and assessment = 'CT1';

-- ================================================================ exact-object validation is atomic
select t6.as_user('aaaaaaaa-0000-0000-0000-000000000061');
select t6.blocked('incomplete subject object is rejected',
  $$select public.submit_assessment_marks('CT1',
    t6.payload('CT1', 90) - 'Introduction to Computer Programming')$$, '22023');
select t6.blocked('unexpected subject is rejected alongside otherwise complete marks',
  $$select public.submit_assessment_marks('CT1',
    t6.payload('CT1', 90) || '{"Chemistry":10}'::jsonb)$$, '22023');
select t6.blocked('JSON user_id cannot impersonate another student and is an unexpected key',
  $$select public.submit_assessment_marks('CT1',
    t6.payload('CT1', 90) || jsonb_build_object(
      'user_id', 'bbbbbbbb-0000-0000-0000-000000000062'))$$, '22023');
select t6.blocked('negative score is rejected before constraint writes',
  $$select public.submit_assessment_marks('CT1',
    jsonb_set(t6.payload('CT1', 90), '{Physics}', '-1'::jsonb))$$, '22023');
select t6.blocked('score above the subject maximum is rejected',
  $$select public.submit_assessment_marks('CT1',
    jsonb_set(t6.payload('CT1', 90), '{Physics}', '21'::jsonb))$$, '22023');
select t6.blocked('numeric-looking JSON string is not accepted as a score',
  $$select public.submit_assessment_marks('CT1',
    jsonb_set(t6.payload('CT1', 90), '{Physics}', '"20"'::jsonb))$$, '22023');
select t6.blocked('boolean score is not accepted as a number',
  $$select public.submit_assessment_marks('CT1',
    jsonb_set(t6.payload('CT1', 90), '{Physics}', 'true'::jsonb))$$, '22023');
select t6.blocked('JSON null score is not accepted as a number',
  $$select public.submit_assessment_marks('CT1',
    jsonb_set(t6.payload('CT1', 90), '{Physics}', 'null'::jsonb))$$, '22023');
select t6.blocked('empty object is not a complete submission',
  $$select public.submit_assessment_marks('CT1', '{}'::jsonb)$$, '22023');
select t6.blocked('array is not a complete subject object',
  $$select public.submit_assessment_marks('CT1', '[]'::jsonb)$$, '22023');
select t6.blocked('JSON null is not a complete subject object',
  $$select public.submit_assessment_marks('CT1', 'null'::jsonb)$$, '22023');
select t6.blocked('unknown assessment is rejected',
  $$select public.submit_assessment_marks('MIDSEM', t6.payload('CT1', 90))$$, '22023');
select t6.blocked('NULL assessment is rejected',
  $$select public.submit_assessment_marks(null::text, t6.payload('CT1', 90))$$, '22023');

reset role;
select t6.eq('every invalid submission preserved own prior scores and timestamps exactly',
  (select count(*)::text from (
    ((select assessment, course, score, updated_at from assessment_atomic_before)
     except
     (select assessment, course, score, updated_at from public.assessment_marks
      where user_id = 'aaaaaaaa-0000-0000-0000-000000000061' and assessment = 'CT1'))
    union all
    ((select assessment, course, score, updated_at from public.assessment_marks
      where user_id = 'aaaaaaaa-0000-0000-0000-000000000061' and assessment = 'CT1')
     except
     (select assessment, course, score, updated_at from assessment_atomic_before))
  ) as changed), '0');
select t6.eq('atomic failures retain five rows totaling 95',
  (select count(*)::text || ':' || sum(score)::text from public.assessment_marks
   where user_id = 'aaaaaaaa-0000-0000-0000-000000000061' and assessment = 'CT1'), '5:95');

-- ================================================================ CT1 average, competition rank, and ties
select t6.as_user('aaaaaaaa-0000-0000-0000-000000000061');
select t6.eq('CT1 leader receives rank one, exact average, percentage, and singleton tie count',
  (select (j->>'rank') || ':' || (j->>'tiedWithYou') || ':' || (j->>'othersWithScore') || ':' ||
          (j->>'total') || ':' || (j->>'maximum') || ':' || (j->>'percentage') || ':' ||
          (j->>'classAverage') || ':' || (j->>'studentCount') || ':' || (j->>'complete')
   from (select public.get_my_assessment_result('CT1') as j) as result),
  '1:1:0:95:110:86.36:83.75:4:true');
select t6.eq('active partial high score does not count as complete or receive a rank',
  (select (j->>'total') || ':' || (j->>'submittedCourses') || ':' || (j->>'complete') || ':' ||
          coalesce(j->>'rank', '<null>') || ':' || coalesce(j->>'classAverage', '<null>') || ':' || (j->>'studentCount')
   from (select public.get_my_assessment_result('ALL') as j) as result),
  '95:5:false:<null>:<null>:0');
select t6.eq('marks array contains only private own course/score objects',
  (select count(*)::text || ':' || bool_and(
      jsonb_typeof(mark->'score') = 'number'
      and (select count(*) from jsonb_object_keys(mark)) = 2
      and mark ? 'course' and mark ? 'score')::text || ':' || sum((mark->>'score')::numeric)::text
   from (select public.get_my_assessment_result('CT1') as j) as result,
        lateral jsonb_array_elements(j->'marks') as entries(mark)), '5:true:95');

reset role;
select t6.as_user('bbbbbbbb-0000-0000-0000-000000000062');
select t6.eq('equal exact totals share competition rank two and tie counts include self',
  (select (j->>'rank') || ':' || (j->>'tiedWithYou') || ':' || (j->>'othersWithScore') || ':' ||
          (j->>'percentage') || ':' || (j->>'classAverage')
   from (select public.get_my_assessment_result('CT1') as j) as result),
  '2:2:1:77.27:83.75');

reset role;
select t6.as_user('cccccccc-0000-0000-0000-000000000061');
select t6.eq('after a preceding tie the next rank is four, not dense rank three',
  (select (j->>'rank') || ':' || (j->>'tiedWithYou') || ':' || (j->>'othersWithScore') || ':' ||
          (j->>'percentage') || ':' || (j->>'studentCount')
   from (select public.get_my_assessment_result('CT1') as j) as result),
  '4:1:0:63.64:4');
select t6.eq('CT2 still has zero complete submissions and null class average',
  (select coalesce(j->>'classAverage', '<null>') || ':' || (j->>'studentCount')
   from (select public.get_my_assessment_result('CT2') as j) as result), '<null>:0');
select t6.eq('ALL needs both windows open and complete marks in all eleven courses',
  (select (j->>'isOpen') || ':' || (j->>'complete') || ':' || (j->>'requiredCourses') || ':' ||
          (j->>'maximum') || ':' || coalesce(j->>'rank', '<null>')
   from (select public.get_my_assessment_result('ALL') as j) as result),
  'false:false:11:270:<null>');

reset role;
select t6.as_user('eeeeeeee-0000-0000-0000-000000000064');
select t6.eq('active incomplete own total remains 80 without assuming the missing course is zero',
  (select (j->>'total') || ':' || (j->>'submittedCourses') || ':' || (j->>'requiredCourses') || ':' ||
          (j->>'complete') || ':' || coalesce(j->>'rank', '<null>') || ':' ||
          coalesce(j->>'tiedWithYou', '<null>') || ':' || (j->>'classAverage') || ':' || (j->>'studentCount')
   from (select public.get_my_assessment_result('CT1') as j) as result),
  '80:4:5:false:<null>:<null>:83.75:4');

-- Re-submitting one complete object updates existing rows rather than adding
-- partial rows, changes timestamps, and immediately re-ranks the class.
reset role;
create temporary table assessment_cr_before as
select assessment, course, score, updated_at
from public.assessment_marks
where user_id = 'cccccccc-0000-0000-0000-000000000061' and assessment = 'CT1';
select t6.as_user('cccccccc-0000-0000-0000-000000000061');
select public.submit_assessment_marks('CT1', t6.payload('CT1', 100));
select t6.eq('CR resubmission reranks CR to first and updates average and percentage',
  (select (j->>'rank') || ':' || (j->>'total') || ':' || (j->>'percentage') || ':' ||
          (j->>'classAverage') || ':' || (j->>'studentCount') || ':' || (j->>'tiedWithYou')
   from (select public.get_my_assessment_result('CT1') as j) as result),
  '1:100:90.91:91.25:4:1');

reset role;
select t6.eq('resubmission remains exactly five rows totaling 100',
  (select count(*)::text || ':' || sum(score)::text from public.assessment_marks
   where user_id = 'cccccccc-0000-0000-0000-000000000061' and assessment = 'CT1'), '5:100');
select t6.eq('every CR resubmitted subject receives a newer clock_timestamp',
  (select bool_and(current.updated_at > prior.updated_at)::text
   from assessment_cr_before as prior
   join public.assessment_marks as current
     on current.user_id = 'cccccccc-0000-0000-0000-000000000061'
    and current.assessment = prior.assessment and current.course = prior.course), 'true');
select t6.as_user('aaaaaaaa-0000-0000-0000-000000000061');
select t6.eq('another participant is reranked downward after CR correction',
  (select j->>'rank' from (select public.get_my_assessment_result('CT1') as j) as result), '2');
reset role;
select t6.as_user('bbbbbbbb-0000-0000-0000-000000000062');
select t6.eq('remaining exact tie retains shared rank and two-way tie count after rerank',
  (select (j->>'rank') || ':' || (j->>'tiedWithYou') || ':' || (j->>'othersWithScore') || ':' ||
          (j->>'classAverage')
   from (select public.get_my_assessment_result('CT1') as j) as result), '3:2:1:91.25');

-- ================================================================ staged CT2 and cumulative ALL results
reset role;
select t6.as_user('cccccccc-0000-0000-0000-000000000061');
select public.set_assessment_open('CT2', true);
select public.submit_assessment_marks('CT2', t6.payload('CT2', 90));
reset role;
select t6.as_user('aaaaaaaa-0000-0000-0000-000000000061');
select public.submit_assessment_marks('CT2', t6.payload('CT2', 120));
reset role;
select t6.as_user('bbbbbbbb-0000-0000-0000-000000000062');
select public.submit_assessment_marks('CT2', t6.payload('CT2', 130));
reset role;
select t6.as_user('dddddddd-0000-0000-0000-000000000063');
select public.submit_assessment_marks('CT2', t6.payload('CT2', 110));
reset role;
select t6.as_user('aaaaaaaa-0000-0000-0000-000000000061');

select t6.eq('ALL result completes eleven rows and combines CT1 95 with CT2 120',
  (select (j->>'assessment') || ':' || (j->>'isOpen') || ':' || (j->>'complete') || ':' ||
          (j->>'submittedCourses') || ':' || (j->>'requiredCourses') || ':' ||
          (j->>'total') || ':' || (j->>'maximum') || ':' || (j->>'percentage') || ':' ||
          (j->>'classAverage') || ':' || (j->>'studentCount')
   from (select public.get_my_assessment_result('ALL') as j) as result),
  'ALL:true:true:11:11:215:270:79.63:203.75:4');
select t6.eq('ALL own marks include both stages only and retain exact numeric scores',
  (select count(*)::text || ':' || bool_and(
      jsonb_typeof(mark->'score') = 'number'
      and (select count(*) from jsonb_object_keys(mark)) = 2
      and mark ? 'course' and mark ? 'score' and not mark ? 'user_id'
      and not mark ? 'assessment')::text || ':' || sum((mark->>'score')::numeric)::text
   from (select public.get_my_assessment_result('ALL') as j) as result,
        lateral jsonb_array_elements(j->'marks') as entries(mark)), '11:true:215');
select t6.eq('stage result does not mix in the other assessment rows',
  (select (j->>'total') || ':' || (j->>'submittedCourses') || ':' || jsonb_array_length(j->'marks')::text
   from (select public.get_my_assessment_result('CT2') as j) as result), '120:6:6');

reset role;
select t6.as_user('bbbbbbbb-0000-0000-0000-000000000062');
select t6.eq('different CT2 stage total changes B to cumulative tie with A',
  (select (j->>'total') || ':' || (j->>'rank') || ':' || (j->>'tiedWithYou') || ':' ||
          (j->>'othersWithScore') || ':' || (j->>'percentage') || ':' || (j->>'classAverage')
   from (select public.get_my_assessment_result('ALL') as j) as result),
  '215:1:2:1:79.63:203.75');
select t6.eq('CT2 own stage leader is independently ranked with CT2 average',
  (select (j->>'rank') || ':' || (j->>'total') || ':' || (j->>'maximum') || ':' ||
          (j->>'percentage') || ':' || (j->>'classAverage') || ':' || (j->>'studentCount')
   from (select public.get_my_assessment_result('CT2') as j) as result),
  '1:130:160:81.25:112.50:4');

reset role;
select t6.as_user('dddddddd-0000-0000-0000-000000000063');
select t6.eq('ALL A/B tie places C at competition rank three',
  (select (j->>'total') || ':' || (j->>'rank') || ':' || (j->>'tiedWithYou') || ':' ||
          (j->>'othersWithScore') || ':' || (j->>'percentage')
   from (select public.get_my_assessment_result('ALL') as j) as result), '195:3:1:0:72.22');

reset role;
select t6.as_user('cccccccc-0000-0000-0000-000000000061');
select t6.eq('ALL cumulative CR rank is four, not dense three, after A/B and C',
  (select (j->>'total') || ':' || (j->>'rank') || ':' || (j->>'percentage') || ':' ||
          (j->>'classAverage') || ':' || (j->>'studentCount')
   from (select public.get_my_assessment_result('ALL') as j) as result), '190:4:70.37:203.75:4');
select t6.eq('CR direct reads still expose only the CR eleven raw rows after both stages',
  (select count(*)::text from public.assessment_marks), '11');

reset role;
select t6.as_user('eeeeeeee-0000-0000-0000-000000000064');
select t6.eq('ALL active incomplete participant sees own total but no cumulative rank',
  (select (j->>'total') || ':' || (j->>'submittedCourses') || ':' || (j->>'requiredCourses') || ':' ||
          (j->>'complete') || ':' || coalesce(j->>'rank', '<null>') || ':' ||
          coalesce(j->>'othersWithScore', '<null>') || ':' || (j->>'classAverage') || ':' ||
          (j->>'studentCount')
   from (select public.get_my_assessment_result('ALL') as j) as result),
  '80:4:11:false:<null>:<null>:203.75:4');

-- Inactive roll 107125028 has perfect CT1/CT2/ALL fixture totals. All preceding
-- rank-one, average, and studentCount assertions would fail if that row or the
-- active partial submission were counted. Recheck authorization with stages open.
reset role;
select t6.as_user('28282828-0000-0000-0000-000000000028');
select t6.blocked('inactive roll 107125028 remains unable to resubmit while stage is open',
  $$select public.submit_assessment_marks('CT2', t6.payload('CT2', 160))$$, '42501');
select t6.blocked('inactive roll 107125028 remains unable to read CT2 rank',
  $$select public.get_my_assessment_result('CT2')$$, '42501');

-- ================================================================ hardening, trusted service grants, and audit cleanup
reset role;
select t6.eq('all three assessment RPCs are security definer with an empty search_path',
  (select (bool_and(prosecdef) and bool_and(coalesce(proconfig::text, '') like '%search_path=%'))::text
   from pg_proc
   where pronamespace = 'public'::regnamespace
     and oid in ('public.set_assessment_open(text,boolean)'::regprocedure,
                 'public.submit_assessment_marks(text,jsonb)'::regprocedure,
                 'public.get_my_assessment_result(text)'::regprocedure)), 'true');
select t6.eq('result RPC exposes exactly one assessment argument and no target user',
  pg_get_function_identity_arguments('public.get_my_assessment_result(text)'::regprocedure),
  'p_assessment text');
select t6.eq('anonymous role has no execute grant on private result RPC',
  has_function_privilege('anon', 'public.get_my_assessment_result(text)', 'EXECUTE')::text, 'false');

select t6.eq('service role has trusted window table grants',
  has_table_privilege('service_role', 'public.assessment_windows', 'SELECT,INSERT,UPDATE,DELETE')::text, 'true');
select t6.eq('service role has trusted course table grants',
  has_table_privilege('service_role', 'public.assessment_courses', 'SELECT,INSERT,UPDATE,DELETE')::text, 'true');
select t6.eq('service role has trusted raw marks table grants',
  has_table_privilege('service_role', 'public.assessment_marks', 'SELECT,INSERT,UPDATE,DELETE')::text, 'true');
select t6.as_service();
select t6.eq('service role bypasses RLS only for trusted server-side management',
  (select count(*)::text from public.assessment_marks), '59');
select t6.eq('service role can perform privileged window maintenance',
  t6.rows($$update public.assessment_windows set updated_at = clock_timestamp()$$)::text, '2');
select t6.eq('service role can activate the known discontinued account administratively',
  t6.rows($$update public.profiles set is_active = true where roll_no = '107125028'$$)::text, '1');
select t6.eq('service role can restore deactivation after the administration check',
  t6.rows($$update public.profiles set is_active = false where roll_no = '107125028'$$)::text, '1');

reset role;
select t6.eq('service fixture restores roll 107125028 inactive before aggregate checks finish',
  (select is_active::text from public.profiles where roll_no = '107125028'), 'false');
delete from auth.users where id = 'cccccccc-0000-0000-0000-000000000061';
select t6.eq('deleting the CR retains both windows and sets private updated_by null',
  (select count(*)::text from public.assessment_windows where updated_by is null), '2');
select t6.eq('deleting a participant cascades only that participant raw assessment marks',
  (select count(*)::text from public.assessment_marks
   where user_id = 'cccccccc-0000-0000-0000-000000000061'), '0');
select t6.eq('window audit cleanup leaves public course configuration intact',
  (select count(*)::text from public.assessment_courses), '11');

select pg_catalog.set_config('request.jwt.claim.sub', '', true);
do $$ begin raise notice 'ALL PRIVATE ASSESSMENT RESULT TESTS PASSED'; end $$;
rollback;
