-- Tests for 0008_subject_relative_grades.sql. Every fixture, role switch and
-- configuration edit is contained in one transaction and rolled back.
begin;

create schema t8;
grant usage on schema t8 to anon, authenticated, service_role;

create function t8.eq(label text, got text, want text) returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'FAIL %: got [%] expected [%]', label, got, want;
  end if;
  raise notice 'PASS  %', label;
end $$;

create function t8.eq_json(label text, got jsonb, want jsonb)
returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'FAIL %: got [%] expected [%]', label, got, want;
  end if;
  raise notice 'PASS  %', label;
end $$;

create function t8.blocked(label text, stmt text, want_state text default null)
returns void language plpgsql as $$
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

create function t8.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  execute 'set local role authenticated';
end $$;

create function t8.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
end $$;

create function t8.subject(document jsonb, course_name text)
returns jsonb language sql stable as $$
  select item
  from jsonb_array_elements(document -> 'subjects') as entries(item)
  where item ->> 'course' = course_name
$$;

-- U01 is an active CR and an eligible participant; U02..U11 are students. The
-- exact discontinued account and an auth-only account are additional negative
-- fixtures and are never included in any active class.
insert into auth.users (id, email, encrypted_password) values
  ('00000000-0000-0000-0000-000000000801', '107125200@iceb.local', 'hash-u01-8'),
  ('00000000-0000-0000-0000-000000000802', '107125201@iceb.local', 'hash-u02-8'),
  ('00000000-0000-0000-0000-000000000803', '107125202@iceb.local', 'hash-u03-8'),
  ('00000000-0000-0000-0000-000000000804', '107125203@iceb.local', 'hash-u04-8'),
  ('00000000-0000-0000-0000-000000000805', '107125204@iceb.local', 'hash-u05-8'),
  ('00000000-0000-0000-0000-000000000806', '107125205@iceb.local', 'hash-u06-8'),
  ('00000000-0000-0000-0000-000000000807', '107125206@iceb.local', 'hash-u07-8'),
  ('00000000-0000-0000-0000-000000000808', '107125207@iceb.local', 'hash-u08-8'),
  ('00000000-0000-0000-0000-000000000809', '107125208@iceb.local', 'hash-u09-8'),
  ('00000000-0000-0000-0000-000000000810', '107125209@iceb.local', 'hash-u10-8'),
  ('00000000-0000-0000-0000-000000000811', '107125210@iceb.local', 'hash-u11-8'),
  ('00000000-0000-0000-0000-000000000828', '107125028@iceb.local', 'hash-discontinued-8'),
  ('00000000-0000-0000-0000-000000000899', '107125299@iceb.local', 'hash-no-profile-8');

insert into public.profiles (id, roll_no, role, is_active) values
  ('00000000-0000-0000-0000-000000000801', '107125200', 'cr', true),
  ('00000000-0000-0000-0000-000000000802', '107125201', 'student', true),
  ('00000000-0000-0000-0000-000000000803', '107125202', 'student', true),
  ('00000000-0000-0000-0000-000000000804', '107125203', 'student', true),
  ('00000000-0000-0000-0000-000000000805', '107125204', 'student', true),
  ('00000000-0000-0000-0000-000000000806', '107125205', 'student', true),
  ('00000000-0000-0000-0000-000000000807', '107125206', 'student', true),
  ('00000000-0000-0000-0000-000000000808', '107125207', 'student', true),
  ('00000000-0000-0000-0000-000000000809', '107125208', 'student', true),
  ('00000000-0000-0000-0000-000000000810', '107125209', 'student', true),
  ('00000000-0000-0000-0000-000000000811', '107125210', 'student', true),
  ('00000000-0000-0000-0000-000000000828', '107125028', 'student', false);

-- ================================================================ authentication, validation, and hardening
select t8.as_anon();
select t8.blocked('anonymous cannot execute subject grades',
  $$select public.get_my_subject_grades('CT1')$$, '42501');
reset role;
select t8.as_user('00000000-0000-0000-0000-000000000899');
select t8.blocked('signed-in auth user without active enrollment is refused',
  $$select public.get_my_subject_grades('CT1')$$, '42501');
reset role;
select t8.as_user('00000000-0000-0000-0000-000000000828');
select t8.blocked('inactive roll 107125028 cannot obtain subject grades',
  $$select public.get_my_subject_grades('ALL')$$, '42501');
reset role;
select t8.as_user('00000000-0000-0000-0000-000000000802');
select t8.blocked('subject grades reject arbitrary assessment',
  $$select public.get_my_subject_grades('MIDSEM')$$, '22023');
select t8.blocked('subject grades reject null assessment',
  $$select public.get_my_subject_grades(null::text)$$, '22023');
select t8.blocked('subject grades have no arbitrary target user argument',
  $$select public.get_my_subject_grades('CT1',
    '00000000-0000-0000-0000-000000000803'::uuid)$$, '42883');

reset role;
select t8.eq('grade RPC exposes exactly its one assessment argument',
  pg_get_function_identity_arguments('public.get_my_subject_grades(text)'::regprocedure),
  'p_assessment text');
select t8.eq('grade RPC is stable security definer with exactly an empty search_path',
  (select (prosecdef and provolatile = 's' and proconfig = array['search_path=""']::text[])::text
   from pg_proc where oid = 'public.get_my_subject_grades(text)'::regprocedure), 'true');
select t8.eq('only authenticated has intended RPC execute privilege',
  (has_function_privilege('authenticated', 'public.get_my_subject_grades(text)', 'EXECUTE')
   and not has_function_privilege('anon', 'public.get_my_subject_grades(text)', 'EXECUTE')
   and not has_function_privilege('service_role', 'public.get_my_subject_grades(text)', 'EXECUTE'))::text,
  'true');

-- ================================================================ independent windows and empty active subjects
reset role;
select t8.as_user('00000000-0000-0000-0000-000000000802');
select t8.eq('empty CT1 emits five canonical subjects with maximum sum 110',
  (select (j->>'isOpen') || ':' || jsonb_array_length(j->'subjects')::text || ':' ||
          sum((item->>'maximum')::numeric)::text || ':' ||
          count(*) filter (where item ? 'score' and item->>'score' is null
            and (item->>'studentCount')::integer = 0
            and item->>'classAverage' is null and item->>'rank' is null)::text
   from (select public.get_my_subject_grades('CT1') as j) result,
        lateral jsonb_array_elements(j->'subjects') entries(item)
   group by j), 'false:5:110:5');
select t8.eq('empty ALL groups six subject names and sums current maxima to 270',
  (select (j->>'isOpen') || ':' || jsonb_array_length(j->'subjects')::text || ':' ||
          sum((item->>'maximum')::numeric)::text || ':' ||
          bool_and(item->>'assessment' = 'ALL')::text
   from (select public.get_my_subject_grades('ALL') as j) result,
        lateral jsonb_array_elements(j->'subjects') entries(item)
   group by j), 'false:6:270:true');
select t8.eq('empty Energy subject is present but CT2-only maximum is 50',
  (select coalesce(s->>'score', '<null>') || ':' || (s->>'maximum') || ':' ||
          (s->>'studentCount')
   from (select t8.subject(public.get_my_subject_grades('ALL'),
     'Energy and Environmental Engineering') as s) result), '<null>:50:0');
select t8.eq('top-level result has exactly assessment isOpen subjects',
  (select string_agg(key, ',' order by key)
   from (select public.get_my_subject_grades('CT2') as j) result,
        lateral jsonb_object_keys(j) keys(key)), 'assessment,isOpen,subjects');

reset role;
select t8.as_user('00000000-0000-0000-0000-000000000801');
select public.set_assessment_open('CT1', true);
reset role;
select t8.as_user('00000000-0000-0000-0000-000000000802');
select t8.eq('opening only CT1 leaves CT2 closed and ALL closed',
  (select (select j->>'isOpen' from (select public.get_my_subject_grades('CT1') j) a) || ':' ||
          (select j->>'isOpen' from (select public.get_my_subject_grades('CT2') j) b) || ':' ||
          (select j->>'isOpen' from (select public.get_my_subject_grades('ALL') j) c)), 'true:false:false');
reset role;
select t8.as_user('00000000-0000-0000-0000-000000000801');
select public.set_assessment_open('CT2', true);
reset role;
select t8.as_user('00000000-0000-0000-0000-000000000802');
select t8.eq('ALL is open only after both CT1 and CT2 are open',
  (select (select j->>'isOpen' from (select public.get_my_subject_grades('CT2') j) a) || ':' ||
          (select j->>'isOpen' from (select public.get_my_subject_grades('ALL') j) b)), 'true:true');
reset role;
select t8.as_user('00000000-0000-0000-0000-000000000801');
select public.set_assessment_open('CT1', false);
reset role;
select t8.as_user('00000000-0000-0000-0000-000000000802');
select t8.eq('closing CT1 independently leaves CT2 open but closes ALL',
  (select (select j->>'isOpen' from (select public.get_my_subject_grades('CT1') j) a) || ':' ||
          (select j->>'isOpen' from (select public.get_my_subject_grades('CT2') j) b) || ':' ||
          (select j->>'isOpen' from (select public.get_my_subject_grades('ALL') j) c)), 'false:true:false');
reset role;
select t8.as_user('00000000-0000-0000-0000-000000000801');
select public.set_assessment_open('CT1', true);

-- ================================================================ raw per-subject fixtures
-- Physics has ten active CT1 scores. Its ties straddle the S and B cutoffs.
reset role;
insert into public.assessment_marks (user_id, assessment, course, score) values
  ('00000000-0000-0000-0000-000000000801', 'CT1', 'Physics', 20),
  ('00000000-0000-0000-0000-000000000802', 'CT1', 'Physics', 20),
  ('00000000-0000-0000-0000-000000000803', 'CT1', 'Physics', 19),
  ('00000000-0000-0000-0000-000000000804', 'CT1', 'Physics', 18),
  ('00000000-0000-0000-0000-000000000805', 'CT1', 'Physics', 18),
  ('00000000-0000-0000-0000-000000000806', 'CT1', 'Physics', 17),
  ('00000000-0000-0000-0000-000000000807', 'CT1', 'Physics', 16),
  ('00000000-0000-0000-0000-000000000808', 'CT1', 'Physics', 15),
  ('00000000-0000-0000-0000-000000000809', 'CT1', 'Physics', 14),
  ('00000000-0000-0000-0000-000000000810', 'CT1', 'Physics', 13);

-- Eleven distinct Linear Algebra scores make ceil(11*.10)=2,
-- ceil(11*.30)=4, and ceil(11*.60)=7 directly observable.
insert into public.assessment_marks (user_id, assessment, course, score)
select ('00000000-0000-0000-0000-0000000008' || lpad((n)::text, 2, '0'))::uuid,
       'CT1', 'Linear Algebra & Calculus', 21 - n
from generate_series(1, 11) as numbers(n);

insert into public.assessment_marks (user_id, assessment, course, score) values
  ('00000000-0000-0000-0000-000000000801', 'CT1', 'Basics of Civil Engineering', 20),
  ('00000000-0000-0000-0000-000000000802', 'CT1', 'Basics of Civil Engineering', 10),
  ('00000000-0000-0000-0000-000000000803', 'CT1', 'Basics of Civil Engineering', 15),
  ('00000000-0000-0000-0000-000000000801', 'CT1', 'Basics of Mechanical Engineering', 15),
  ('00000000-0000-0000-0000-000000000802', 'CT1', 'Basics of Mechanical Engineering', 20),
  ('00000000-0000-0000-0000-000000000801', 'CT1', 'Introduction to Computer Programming', 25);

insert into public.assessment_marks (user_id, assessment, course, score) values
  ('00000000-0000-0000-0000-000000000801', 'CT2', 'Physics', 18),
  ('00000000-0000-0000-0000-000000000802', 'CT2', 'Physics', 16),
  ('00000000-0000-0000-0000-000000000803', 'CT2', 'Physics', 20),
  ('00000000-0000-0000-0000-000000000804', 'CT2', 'Physics', 12),
  ('00000000-0000-0000-0000-000000000805', 'CT2', 'Physics', 14),
  ('00000000-0000-0000-0000-000000000806', 'CT2', 'Physics', 10),
  ('00000000-0000-0000-0000-000000000807', 'CT2', 'Physics', 8),
  ('00000000-0000-0000-0000-000000000808', 'CT2', 'Physics', 6),
  ('00000000-0000-0000-0000-000000000809', 'CT2', 'Physics', 4),
  ('00000000-0000-0000-0000-000000000810', 'CT2', 'Physics', 2),
  ('00000000-0000-0000-0000-000000000811', 'CT2', 'Physics', 20);

insert into public.assessment_marks (user_id, assessment, course, score)
select ('00000000-0000-0000-0000-0000000008' || lpad((n)::text, 2, '0'))::uuid,
       'CT2', 'Linear Algebra & Calculus', 18 - n
from generate_series(1, 11) as numbers(n);

insert into public.assessment_marks (user_id, assessment, course, score) values
  ('00000000-0000-0000-0000-000000000801', 'CT2', 'Basics of Civil Engineering', 16),
  ('00000000-0000-0000-0000-000000000802', 'CT2', 'Basics of Civil Engineering', 14),
  ('00000000-0000-0000-0000-000000000803', 'CT2', 'Basics of Civil Engineering', 15),
  ('00000000-0000-0000-0000-000000000801', 'CT2', 'Basics of Mechanical Engineering', 14),
  ('00000000-0000-0000-0000-000000000802', 'CT2', 'Basics of Mechanical Engineering', 19),
  ('00000000-0000-0000-0000-000000000801', 'CT2', 'Introduction to Computer Programming', 20),
  ('00000000-0000-0000-0000-000000000801', 'CT2', 'Energy and Environmental Engineering', 40),
  ('00000000-0000-0000-0000-000000000802', 'CT2', 'Energy and Environmental Engineering', 50),
  ('00000000-0000-0000-0000-000000000803', 'CT2', 'Energy and Environmental Engineering', 30);

-- Perfect discontinued-account rows would change every count/average/rank if
-- active enrollment were not enforced independently for each subject.
insert into public.assessment_marks (user_id, assessment, course, score)
select '00000000-0000-0000-0000-000000000828', assessment, course, max_score
from public.assessment_courses;

-- ================================================================ own row RLS and anonymous output shape
select t8.as_user('00000000-0000-0000-0000-000000000801');
select t8.eq('CR direct raw read includes only owned eleven stage marks',
  (select count(*)::text || ':' || sum(score)::text from public.assessment_marks), '11:225');
select t8.eq('CR cannot read another student raw score despite aggregate rank access',
  (select count(*)::text from public.assessment_marks
   where user_id = '00000000-0000-0000-0000-000000000802'), '0');
select t8.blocked('CR cannot directly update another raw assessment row',
  $$update public.assessment_marks set score = 0
    where user_id = '00000000-0000-0000-0000-000000000802'$$, '42501');
select t8.eq('CT1 owns stage score rather than CT2 or cumulative score',
  (select (s->>'score') || ':' || (s->>'maximum')
   from (select t8.subject(public.get_my_subject_grades('CT1'), 'Physics') s) result), '20:20');
select t8.eq('each subject has exactly the eleven public privacy-safe keys',
  (select bool_and(keys = 'assessment,classAverage,course,grade,maximum,othersWithScore,percentage,rank,score,studentCount,tiedWithYou')::text
   from (
     select string_agg(key, ',' order by key) as keys
     from (select public.get_my_subject_grades('ALL') as j) result,
          lateral jsonb_array_elements(j->'subjects') entries(item),
          lateral jsonb_object_keys(item) fields(key)
     group by item
   ) subject_keys), 'true');
select t8.eq('no subject identity leaderboard roster or raw-marks fields exist',
  (select bool_and(not item ?| array[
     'id','user_id','student_id','roll_no','email','display_name','profile',
     'leaderboard','students','class','marks','scores','others','updated_at'])::text
   from (select public.get_my_subject_grades('ALL') as j) result,
        lateral jsonb_array_elements(j->'subjects') entries(item)), 'true');
select t8.eq('response text cannot leak another enrolled user identity',
  (select (position('00000000-0000-0000-0000-000000000802' in j::text) = 0
           and position('107125201' in j::text) = 0
           and position('107125201@iceb.local' in j::text) = 0)::text
   from (select public.get_my_subject_grades('ALL') as j) result), 'true');

reset role;
select t8.as_user('00000000-0000-0000-0000-000000000802');
select t8.eq('student direct raw reads remain limited to owned stage marks',
  (select count(*)::text || ':' || bool_and(user_id = auth.uid())::text
   from public.assessment_marks), '9:true');

-- Cache each student's own CT1 projection so boundary grades can be checked
-- without exposing anyone's score, identity, or list through another RPC.
reset role;
create temporary table own_ct1_results (user_id uuid primary key, document jsonb);
grant insert on own_ct1_results to authenticated;
select t8.as_user('00000000-0000-0000-0000-000000000801');
insert into own_ct1_results values ('00000000-0000-0000-0000-000000000801', public.get_my_subject_grades('CT1'));
reset role; select t8.as_user('00000000-0000-0000-0000-000000000802');
insert into own_ct1_results values ('00000000-0000-0000-0000-000000000802', public.get_my_subject_grades('CT1'));
reset role; select t8.as_user('00000000-0000-0000-0000-000000000803');
insert into own_ct1_results values ('00000000-0000-0000-0000-000000000803', public.get_my_subject_grades('CT1'));
reset role; select t8.as_user('00000000-0000-0000-0000-000000000804');
insert into own_ct1_results values ('00000000-0000-0000-0000-000000000804', public.get_my_subject_grades('CT1'));
reset role; select t8.as_user('00000000-0000-0000-0000-000000000805');
insert into own_ct1_results values ('00000000-0000-0000-0000-000000000805', public.get_my_subject_grades('CT1'));
reset role; select t8.as_user('00000000-0000-0000-0000-000000000806');
insert into own_ct1_results values ('00000000-0000-0000-0000-000000000806', public.get_my_subject_grades('CT1'));
reset role; select t8.as_user('00000000-0000-0000-0000-000000000807');
insert into own_ct1_results values ('00000000-0000-0000-0000-000000000807', public.get_my_subject_grades('CT1'));
reset role; select t8.as_user('00000000-0000-0000-0000-000000000808');
insert into own_ct1_results values ('00000000-0000-0000-0000-000000000808', public.get_my_subject_grades('CT1'));
reset role; select t8.as_user('00000000-0000-0000-0000-000000000809');
insert into own_ct1_results values ('00000000-0000-0000-0000-000000000809', public.get_my_subject_grades('CT1'));
reset role; select t8.as_user('00000000-0000-0000-0000-000000000810');
insert into own_ct1_results values ('00000000-0000-0000-0000-000000000810', public.get_my_subject_grades('CT1'));
reset role; select t8.as_user('00000000-0000-0000-0000-000000000811');
insert into own_ct1_results values ('00000000-0000-0000-0000-000000000811', public.get_my_subject_grades('CT1'));
reset role;

select t8.eq('ceil S A B boundaries are ranks 2 4 and 7 for eleven students',
  (select string_agg(coalesce(item->>'rank', '<null>') || ':' || coalesce(item->>'grade', '<null>'),
                     ',' order by results.user_id)
   from own_ct1_results results,
        lateral (select t8.subject(document, 'Linear Algebra & Calculus') item) subject),
  '1:S,2:S,3:A,4:A,5:B,6:B,7:B,8:C,9:C,10:C,11:C');
select t8.eq('boundary ties receive higher grade and competition ranks retain gaps',
  (select string_agg(coalesce(item->>'rank', '<null>') || ':' || coalesce(item->>'grade', '<null>'),
                     ',' order by results.user_id)
   from own_ct1_results results,
        lateral (select t8.subject(document, 'Physics') item) subject),
  '1:S,1:S,3:A,4:B,4:B,6:B,7:C,8:C,9:C,10:C,<null>:<null>');
select t8.eq('tie count includes caller while others count excludes caller',
  (select (select (item->>'tiedWithYou') || ':' || (item->>'othersWithScore')
           from own_ct1_results results,
                lateral (select t8.subject(document, 'Physics') item) subject
           where user_id = '00000000-0000-0000-0000-000000000801') || ':' ||
          (select (item->>'tiedWithYou') || ':' || (item->>'othersWithScore')
           from own_ct1_results results,
                lateral (select t8.subject(document, 'Physics') item) subject
           where user_id = '00000000-0000-0000-0000-000000000803')),
  '2:1:1:0');
select t8.eq('Physics class average and denominator omit inactive and unsubmitted profiles',
  (select (item->>'studentCount') || ':' || (item->>'classAverage') || ':' ||
          (item->>'score') || ':' || (item->>'percentage')
   from own_ct1_results results,
        lateral (select t8.subject(document, 'Physics') item) subject
   where user_id = '00000000-0000-0000-0000-000000000801'), '10:17.00:20:100.00');
select t8.eq('every subject independently computes its own class denominator and average',
  (select string_agg(item->>'course' || '=' || (item->>'studentCount') || ':' ||
                     coalesce(item->>'classAverage', '<null>'), ',' order by item->>'course')
   from own_ct1_results results,
        lateral jsonb_array_elements(document->'subjects') entries(item)
   where user_id = '00000000-0000-0000-0000-000000000801'),
  'Basics of Civil Engineering=3:15.00,Basics of Mechanical Engineering=2:17.50,Introduction to Computer Programming=1:25.00,Linear Algebra & Calculus=11:15.00,Physics=10:17.00');
select t8.eq('unsubmitted own subject nulls score percentage rank ties others and grade',
  (select coalesce(item->>'score', '<null>') || ':' || coalesce(item->>'percentage', '<null>') || ':' ||
          coalesce(item->>'rank', '<null>') || ':' || coalesce(item->>'tiedWithYou', '<null>') || ':' ||
          coalesce(item->>'othersWithScore', '<null>') || ':' || coalesce(item->>'grade', '<null>') || ':' ||
          (item->>'maximum') || ':' || (item->>'studentCount')
   from own_ct1_results results,
        lateral (select t8.subject(document, 'Physics') item) subject
   where user_id = '00000000-0000-0000-0000-000000000811'),
  '<null>:<null>:<null>:<null>:<null>:<null>:20:10');
select t8.eq('no unrelated subject completion is required to rank Linear Algebra',
  (select (item->>'score') || ':' || (item->>'rank') || ':' || (item->>'studentCount') || ':' ||
          (item->>'classAverage')
   from own_ct1_results results,
        lateral (select t8.subject(document, 'Linear Algebra & Calculus') item) subject
   where user_id = '00000000-0000-0000-0000-000000000811'), '10:11:11:15.00');
select t8.eq('subjects have a stable stage and course-name ordering',
  (select bool_and(course_order = expected_order)::text
   from (
     select results.user_id,
            string_agg(item->>'assessment' || ':' || (item->>'course'), ',' order by item->>'assessment', item->>'course') course_order,
            string_agg(item->>'assessment' || ':' || (item->>'course'), ',') expected_order
     from own_ct1_results results,
          lateral jsonb_array_elements(document->'subjects') entries(item)
     group by results.user_id
   ) ordering), 'true');
select t8.eq('discontinued perfect raw marks remain present but never enroll in a class',
  (select count(*)::text || ':' || sum(score)::text from public.assessment_marks
   where user_id = '00000000-0000-0000-0000-000000000828'), '11:270');

-- ================================================================ stage and exact cumulative subject values
select t8.as_user('00000000-0000-0000-0000-000000000801');
select t8.eq('current CT1 subject maxima still sum only to canonical 110',
  (select sum((item->>'maximum')::numeric)::text || ':' ||
          sum((item->>'score')::numeric)::text
   from (select public.get_my_subject_grades('CT1') j) result,
        lateral jsonb_array_elements(j->'subjects') entries(item)), '110:100');
select t8.eq('current CT2 subject maxima sum to 160 without CT1 scores',
  (select sum((item->>'maximum')::numeric)::text || ':' ||
          sum((item->>'score')::numeric)::text
   from (select public.get_my_subject_grades('CT2') j) result,
        lateral jsonb_array_elements(j->'subjects') entries(item)), '160:125');
select t8.eq('six ALL subject maxima sum to 270 and own subject scores sum to 225',
  (select jsonb_array_length(j->'subjects')::text || ':' ||
          sum((item->>'maximum')::numeric)::text || ':' ||
          sum((item->>'score')::numeric)::text
   from (select public.get_my_subject_grades('ALL') j) result,
        lateral jsonb_array_elements(j->'subjects') entries(item)
   group by j), '6:270:225');
select t8.eq_json('ALL returns exact independent cumulative scores maxima and percentages',
  (select jsonb_object_agg(item->>'course', jsonb_build_array(
     (item->>'score')::numeric,
     (item->>'maximum')::numeric,
     (item->>'percentage')::numeric))
   from (select public.get_my_subject_grades('ALL') j) result,
        lateral jsonb_array_elements(j->'subjects') entries(item)),
  '{
    "Linear Algebra & Calculus":[37,40,92.50],
    "Physics":[38,40,95.00],
    "Basics of Civil Engineering":[36,40,90.00],
    "Basics of Mechanical Engineering":[29,40,72.50],
    "Introduction to Computer Programming":[45,60,75.00],
    "Energy and Environmental Engineering":[40,50,80.00]
  }'::jsonb);
select t8.eq('Physics cumulative class uses ten complete same-subject pairs not overall totals',
  (select (s->>'score') || ':' || (s->>'studentCount') || ':' || (s->>'classAverage') || ':' ||
          (s->>'rank') || ':' || (s->>'tiedWithYou') || ':' || (s->>'othersWithScore') || ':' || (s->>'grade')
   from (select t8.subject(public.get_my_subject_grades('ALL'), 'Physics') s) result),
  '38:10:28.00:2:1:0:A');
select t8.eq_json('Energy ALL is exactly its independent CT2-only class',
  t8.subject(public.get_my_subject_grades('ALL'), 'Energy and Environmental Engineering') - 'assessment',
  t8.subject(public.get_my_subject_grades('CT2'), 'Energy and Environmental Engineering') - 'assessment');
select t8.eq('Energy CT2 class average and tie fields are subject-local',
  (select (s->>'score') || ':' || (s->>'maximum') || ':' || (s->>'studentCount') || ':' ||
          (s->>'classAverage') || ':' || (s->>'rank') || ':' || (s->>'tiedWithYou') || ':' ||
          (s->>'othersWithScore')
   from (select t8.subject(public.get_my_subject_grades('ALL'),
     'Energy and Environmental Engineering') s) result), '40:50:3:40.00:2:1:0');

reset role;
select t8.as_user('00000000-0000-0000-0000-000000000811');
select t8.eq('CT2 Physics can rank caller who never submitted CT1 Physics',
  (select (s->>'score') || ':' || (s->>'rank') || ':' || (s->>'tiedWithYou') || ':' ||
          (s->>'othersWithScore') || ':' || (s->>'studentCount') || ':' || (s->>'classAverage')
   from (select t8.subject(public.get_my_subject_grades('CT2'), 'Physics') s) result),
  '20:1:2:1:11:11.82');
select t8.eq('ALL Physics nulls incomplete own pair and excludes it from cohort',
  (select coalesce(s->>'score', '<null>') || ':' || coalesce(s->>'percentage', '<null>') || ':' ||
          coalesce(s->>'rank', '<null>') || ':' || coalesce(s->>'tiedWithYou', '<null>') || ':' ||
          coalesce(s->>'othersWithScore', '<null>') || ':' || coalesce(s->>'grade', '<null>') || ':' ||
          (s->>'maximum') || ':' || (s->>'studentCount') || ':' || (s->>'classAverage')
   from (select t8.subject(public.get_my_subject_grades('ALL'), 'Physics') s) result),
  '<null>:<null>:<null>:<null>:<null>:<null>:40:10:28.00');
select t8.eq('ALL Linear needs no marks in any unrelated subject',
  (select (s->>'score') || ':' || (s->>'maximum') || ':' || (s->>'percentage') || ':' ||
          (s->>'rank') || ':' || (s->>'studentCount') || ':' || (s->>'classAverage')
   from (select t8.subject(public.get_my_subject_grades('ALL'), 'Linear Algebra & Calculus') s) result),
  '17:40:42.50:11:11:27.00');
select t8.eq('missing Energy still returns its independent CT2 class statistics',
  (select coalesce(s->>'score', '<null>') || ':' || coalesce(s->>'rank', '<null>') || ':' ||
          (s->>'studentCount') || ':' || (s->>'classAverage')
   from (select t8.subject(public.get_my_subject_grades('ALL'),
     'Energy and Environmental Engineering') s) result), '<null>:<null>:3:40.00');

-- ================================================================ dynamic maxima and active-subject selection
reset role;
select t8.as_user('00000000-0000-0000-0000-000000000801');
select public.update_assessment_courses('CT1', '[
  {"course":"Linear Algebra & Calculus","max_score":35},
  {"course":"Physics","max_score":20},
  {"course":"Basics of Civil Engineering","max_score":20},
  {"course":"Basics of Mechanical Engineering","max_score":20},
  {"course":"Introduction to Computer Programming","max_score":30}
  ]'::jsonb);
select public.update_assessment_courses('CT2', '[
  {"course":"Linear Algebra & Calculus","max_score":45},
  {"course":"Physics","max_score":20},
  {"course":"Basics of Civil Engineering","max_score":20},
  {"course":"Basics of Mechanical Engineering","max_score":20},
  {"course":"Introduction to Computer Programming","max_score":30},
  {"course":"Energy and Environmental Engineering","max_score":50}
  ]'::jsonb);
select t8.eq('dynamic CT1 CT2 and ALL maxima use edited 35 45 and cumulative 80',
  (select (select (s->>'maximum') || ':' || (s->>'percentage')
           from (select t8.subject(public.get_my_subject_grades('CT1'), 'Linear Algebra & Calculus') s) a) || ':' ||
          (select (s->>'maximum') || ':' || (s->>'percentage')
           from (select t8.subject(public.get_my_subject_grades('CT2'), 'Linear Algebra & Calculus') s) b) || ':' ||
          (select (s->>'maximum') || ':' || (s->>'percentage') || ':' || (s->>'score') || ':' || (s->>'classAverage')
           from (select t8.subject(public.get_my_subject_grades('ALL'), 'Linear Algebra & Calculus') s) c)),
  '35:57.14:45:37.78:80:46.25:37:27.00');
select t8.eq('arbitrary max edits preserve raw ranking and independent subject average',
  (select (s->>'rank') || ':' || (s->>'grade') || ':' || (s->>'studentCount') || ':' || (s->>'classAverage')
   from (select t8.subject(public.get_my_subject_grades('CT1'), 'Linear Algebra & Calculus') s) result),
  '1:S:11:15.00');
select t8.eq('dynamic canonical maximum sums are not hardcoded to 110 160 or 270',
  (select (select sum((item->>'maximum')::numeric)::text
           from (select public.get_my_subject_grades('CT1') j) result,
                lateral jsonb_array_elements(j->'subjects') entries(item)) || ':' ||
          (select sum((item->>'maximum')::numeric)::text
           from (select public.get_my_subject_grades('CT2') j) result,
                lateral jsonb_array_elements(j->'subjects') entries(item)) || ':' ||
          (select sum((item->>'maximum')::numeric)::text
           from (select public.get_my_subject_grades('ALL') j) result,
                lateral jsonb_array_elements(j->'subjects') entries(item))), '125:185:310');
select public.set_assessment_open('CT1', true);
select t8.blocked('submission validation rejects a value above new dynamic maximum',
  $$select public.submit_assessment_marks('CT1', '{
    "Linear Algebra & Calculus":36,"Physics":20,
    "Basics of Civil Engineering":20,"Basics of Mechanical Engineering":15,
    "Introduction to Computer Programming":25}'::jsonb)$$, '22023');
select public.submit_assessment_marks('CT1', '{
  "Linear Algebra & Calculus":30,"Physics":20,
  "Basics of Civil Engineering":20,"Basics of Mechanical Engineering":15,
  "Introduction to Computer Programming":25}'::jsonb);
select t8.eq('submission accepts formerly excessive raw score within new dynamic maximum',
  (select (s->>'score') || ':' || (s->>'maximum') || ':' || (s->>'percentage')
   from (select t8.subject(public.get_my_subject_grades('CT1'), 'Linear Algebra & Calculus') s) result),
  '30:35:85.71');
select t8.eq('changed own raw score is cumulatively summed only within that subject',
  (select (s->>'score') || ':' || (s->>'maximum') || ':' || (s->>'percentage')
   from (select t8.subject(public.get_my_subject_grades('ALL'), 'Linear Algebra & Calculus') s) result),
  '47:80:58.75');

-- Remove Physics from both stages. Its older raw rows must remain private and
-- intact, but neither stage nor ALL may expose a rankable Physics entry.
select public.update_assessment_courses('CT1', '[
  {"course":"Linear Algebra & Calculus","max_score":35},
  {"course":"Basics of Civil Engineering","max_score":20},
  {"course":"Basics of Mechanical Engineering","max_score":20},
  {"course":"Introduction to Computer Programming","max_score":30}
  ]'::jsonb);
select public.update_assessment_courses('CT2', '[
  {"course":"Linear Algebra & Calculus","max_score":45},
  {"course":"Basics of Civil Engineering","max_score":20},
  {"course":"Basics of Mechanical Engineering","max_score":20},
  {"course":"Introduction to Computer Programming","max_score":30},
  {"course":"Energy and Environmental Engineering","max_score":50}
  ]'::jsonb);
select t8.eq('removed active subject is no longer emitted or rankable in any stage',
  (select (select count(*) from jsonb_array_elements(public.get_my_subject_grades('CT1')->'subjects') item
           where item->>'course' = 'Physics')::text || ':' ||
          (select count(*) from jsonb_array_elements(public.get_my_subject_grades('CT2')->'subjects') item
           where item->>'course' = 'Physics')::text || ':' ||
          (select count(*) from jsonb_array_elements(public.get_my_subject_grades('ALL')->'subjects') item
           where item->>'course' = 'Physics')), '0:0:0');
select t8.eq('deactivation never removes other independently emitted subjects',
  (select jsonb_array_length(public.get_my_subject_grades('CT1')->'subjects')::text || ':' ||
          jsonb_array_length(public.get_my_subject_grades('CT2')->'subjects')::text || ':' ||
          jsonb_array_length(public.get_my_subject_grades('ALL')->'subjects')::text), '4:5:5');
reset role;
select t8.eq('deactivation preserves all older Physics rows without using them for ranking',
  (select count(*)::text || ':' || count(distinct user_id)::text
   from public.assessment_marks where course = 'Physics'), '23:12');

-- Reactivating only CT1 makes ALL a CT1-only Physics class, just as Energy is
-- CT2-only by default. It must reuse the older CT1 rows and ignore CT2-only
-- raw rows until CT2 Physics is active again.
select t8.as_user('00000000-0000-0000-0000-000000000801');
select public.update_assessment_courses('CT1', '[
  {"course":"Physics","max_score":25},
  {"course":"Linear Algebra & Calculus","max_score":35},
  {"course":"Basics of Civil Engineering","max_score":20},
  {"course":"Basics of Mechanical Engineering","max_score":20},
  {"course":"Introduction to Computer Programming","max_score":30}
  ]'::jsonb);
select t8.eq('CT1 reactivation restores older raw score with a new arbitrary maximum',
  (select (s->>'score') || ':' || (s->>'maximum') || ':' || (s->>'percentage') || ':' ||
          (s->>'rank') || ':' || (s->>'studentCount') || ':' || (s->>'classAverage')
   from (select t8.subject(public.get_my_subject_grades('CT1'), 'Physics') s) result),
  '20:25:80.00:1:10:17.00');
select t8.eq_json('ALL with only CT1 Physics active exactly follows CT1 not CT2',
  t8.subject(public.get_my_subject_grades('ALL'), 'Physics') - 'assessment',
  t8.subject(public.get_my_subject_grades('CT1'), 'Physics') - 'assessment');
select t8.eq('CT2 Physics remains removed during CT1-only reactivation',
  (select count(*)::text from jsonb_array_elements(public.get_my_subject_grades('CT2')->'subjects') item
   where item->>'course' = 'Physics'), '0');
reset role;
select t8.as_user('00000000-0000-0000-0000-000000000811');
select t8.eq('inactive CT2 row cannot complete CT1-only cumulative subject for another caller',
  (select coalesce(s->>'score', '<null>') || ':' || coalesce(s->>'rank', '<null>') || ':' ||
          (s->>'studentCount') || ':' || (s->>'classAverage')
   from (select t8.subject(public.get_my_subject_grades('ALL'), 'Physics') s) result),
  '<null>:<null>:10:17.00');

reset role;
select pg_catalog.set_config('request.jwt.claim.sub', '', true);
do $$ begin raise notice 'ALL SUBJECT-WISE RELATIVE GRADE TESTS PASSED'; end $$;
rollback;
