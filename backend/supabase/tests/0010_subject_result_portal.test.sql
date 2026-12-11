-- Tests for 0010_subject_result_portal.sql. Every fixture and assertion is
-- rolled back at the end; schema changes remain for later migrations/tests.

begin;

create schema t10;
grant usage on schema t10 to anon, authenticated, service_role;

create function t10.eq(label text, got text, want text) returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'FAIL %: got [%] expected [%]', label, got, want;
  end if;
  raise notice 'PASS  %', label;
end $$;

create function t10.blocked(label text, stmt text, want_state text default null) returns void language plpgsql as $$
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

create function t10.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  execute 'set local role authenticated';
end $$;

create function t10.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
end $$;

-- ================================================================ fixtures
insert into auth.users (id, email, encrypted_password) values
  ('cccccccc-0000-0000-0000-000000001001', '107126100@iceb.local', 'hash-cr-10'),
  ('aaaaaaaa-0000-0000-0000-000000001002', '107126101@iceb.local', 'hash-a-10'),
  ('bbbbbbbb-0000-0000-0000-000000001003', '107126102@iceb.local', 'hash-b-10'),
  ('dddddddd-0000-0000-0000-000000001004', '107126103@iceb.local', 'hash-c-10'),
  ('eeeeeeee-0000-0000-0000-000000001005', '107126104@iceb.local', 'hash-d-10'),
  ('11111111-0000-0000-0000-000000001006', '107126105@iceb.local', 'hash-inactive-10'),
  ('ffffffff-0000-0000-0000-000000001007', '107126106@iceb.local', 'hash-no-profile-10');

insert into public.profiles (id, roll_no, role, is_active) values
  ('cccccccc-0000-0000-0000-000000001001', '107126100', 'cr', true),
  ('aaaaaaaa-0000-0000-0000-000000001002', '107126101', 'student', true),
  ('bbbbbbbb-0000-0000-0000-000000001003', '107126102', 'student', true),
  ('dddddddd-0000-0000-0000-000000001004', '107126103', 'student', true),
  ('eeeeeeee-0000-0000-0000-000000001005', '107126104', 'student', true),
  ('11111111-0000-0000-0000-000000001006', '107126105', 'student', false);

-- ================================================================ schema and seeds
select t10.eq('CT1 now has six active subjects and a 160 maximum',
  (select count(*)::text || ':' || sum(max_score)::text
   from public.assessment_courses where assessment = 'CT1' and is_active), '6:160');
select t10.eq('Energy is a CT1 subject too, sharing the 50-mark default',
  (select max_score::text from public.assessment_courses
   where assessment = 'CT1' and course = 'Energy and Environmental Engineering'), '50');
select t10.eq('both stages now expose the same six subject names',
  (select string_agg(distinct course, ',' order by course) from public.assessment_courses
   where assessment = 'CT1'), (select string_agg(distinct course, ',' order by course) from public.assessment_courses
   where assessment = 'CT2'));
select t10.eq('all twelve subject windows seed closed with no audit creator',
  (select count(*)::text from public.assessment_subject_windows
   where not is_open and updated_by is null), '12');
select t10.eq('each canonical subject+exam has exactly one window row',
  (select count(*)::text from public.assessment_subject_windows), '12');

-- ================================================================ privileges
select t10.as_anon();
select t10.blocked('anonymous cannot read subject windows',
  $$select assessment, course, is_open from public.assessment_subject_windows$$, '42501');
select t10.blocked('anonymous cannot toggle a subject window',
  $$select public.set_subject_window('CT1', 'Physics', true)$$, '42501');
select t10.blocked('anonymous cannot save a subject mark',
  $$select public.submit_subject_mark('CT1', 'Physics', 10)$$, '42501');
select t10.blocked('anonymous cannot read the portal',
  $$select public.get_my_result_portal()$$, '42501');
select t10.blocked('anonymous cannot read all marks',
  $$select public.get_all_assessment_marks()$$, '42501');

select t10.as_user('aaaaaaaa-0000-0000-0000-000000001002');
select t10.blocked('a student cannot toggle a subject window',
  $$select public.set_subject_window('CT1', 'Physics', true)$$, '42501');
select t10.blocked('a student cannot read the CR marks table',
  $$select public.get_all_assessment_marks()$$, '42501');
select t10.eq('students may read the public subject-window rows',
  (select count(*)::text from public.assessment_subject_windows), '12');

select t10.as_user('cccccccc-0000-0000-0000-000000001001');
select public.set_subject_window('CT1', 'Physics', true);
select public.set_subject_window('CT2', 'Physics', true);
select t10.eq('CR toggle opens only Physics in each stage',
  (select count(*)::text from public.assessment_subject_windows where is_open), '2');

-- ================================================================ per-subject saves
select t10.as_user('aaaaaaaa-0000-0000-0000-000000001002');
select public.submit_subject_mark('CT1', 'Physics', 18.5);
select public.submit_subject_mark('CT2', 'Physics', 20);
select t10.blocked('a closed subject window blocks only that subject',
  $$select public.submit_subject_mark('CT1', 'Linear Algebra & Calculus', 15)$$, '42501');
select t10.blocked('scores above the configured maximum are refused',
  $$select public.submit_subject_mark('CT1', 'Physics', 20.5)$$, '22023');
select t10.blocked('negative scores are refused',
  $$select public.submit_subject_mark('CT1', 'Physics', -1)$$, '22023');
select t10.blocked('inactive subjects cannot receive marks',
  $$select public.submit_subject_mark('CT1', 'Chemistry', 1)$$, '22023');

select t10.as_user('bbbbbbbb-0000-0000-0000-000000001003');
select public.submit_subject_mark('CT1', 'Physics', 10);
select public.submit_subject_mark('CT2', 'Physics', 10);

select t10.as_user('dddddddd-0000-0000-0000-000000001004');
select public.submit_subject_mark('CT1', 'Physics', 15);

select t10.as_user('eeeeeeee-0000-0000-0000-000000001005');
select public.submit_subject_mark('CT1', 'Physics', 20);

select t10.as_user('11111111-0000-0000-0000-000000001006');
select t10.blocked('an inactive account cannot save marks',
  $$select public.submit_subject_mark('CT1', 'Physics', 20)$$, '42501');

-- ================================================================ student portal
select t10.as_user('aaaaaaaa-0000-0000-0000-000000001002');
create temporary table t10_portal as select public.get_my_result_portal() as doc;

select t10.eq('portal emits all six subjects exactly once',
  (select count(*)::text || ':' || count(distinct item ->> 'course')::text
   from t10_portal, lateral jsonb_array_elements(doc -> 'subjects') item), '6:6');
select t10.eq('own CT1 Physics score is returned with live cohort statistics',
  (select ((item -> 'stages' -> 'CT1') ->> 'score') || ':' ||
          ((item -> 'stages' -> 'CT1') ->> 'studentCount') || ':' ||
          ((item -> 'stages' -> 'CT1') ->> 'average') || ':' ||
          ((item -> 'stages' -> 'CT1') ->> 'median') || ':' ||
          ((item -> 'stages' -> 'CT1') ->> 'isOpen') || ':' ||
          ((item -> 'stages' -> 'CT1') ->> 'maximum')
   from t10_portal, lateral jsonb_array_elements(doc -> 'subjects') item
   where item ->> 'course' = 'Physics'), '18.5:4:15.88:16.75:true:20');
select t10.eq('CT2 Physics aggregates only its own two submissions',
  (select ((item -> 'stages' -> 'CT2') ->> 'score') || ':' ||
          ((item -> 'stages' -> 'CT2') ->> 'studentCount') || ':' ||
          ((item -> 'stages' -> 'CT2') ->> 'average') || ':' ||
          ((item -> 'stages' -> 'CT2') ->> 'median')
   from t10_portal, lateral jsonb_array_elements(doc -> 'subjects') item
   where item ->> 'course' = 'Physics'), '20:2:15.00:15.00');
select t10.eq('Physics total is CT1+CT2 only for students who submitted both stages',
  (select ((item -> 'total') ->> 'score') || ':' ||
          ((item -> 'total') ->> 'maximum') || ':' ||
          ((item -> 'total') ->> 'complete') || ':' ||
          ((item -> 'total') ->> 'studentCount') || ':' ||
          ((item -> 'total') ->> 'average') || ':' ||
          ((item -> 'total') ->> 'median')
   from t10_portal, lateral jsonb_array_elements(doc -> 'subjects') item
   where item ->> 'course' = 'Physics'), '38.5:40:true:2:29.25:29.25');
select t10.eq('a subject with no saved mark stays blank and its total is incomplete',
  (select coalesce(((item -> 'total') ->> 'score'), '<null>') || ':' ||
          coalesce(((item -> 'total') ->> 'complete'), '<null>') || ':' ||
          coalesce(((item -> 'total') ->> 'studentCount'), '<null>') || ':' ||
          coalesce(((item -> 'stages' -> 'CT1') ->> 'score'), '<null>')
   from t10_portal, lateral jsonb_array_elements(doc -> 'subjects') item
   where item ->> 'course' = 'Linear Algebra & Calculus'), '<null>:false:0:<null>');
select t10.eq('Energy exposes both stages and a 100-mark total',
  (select ((item -> 'total') ->> 'maximum')
   from t10_portal, lateral jsonb_array_elements(doc -> 'subjects') item
   where item ->> 'course' = 'Energy and Environmental Engineering'), '100');
select t10.eq('portal response has no rank or grade fields anywhere',
  (position('"rank"' in (select doc::text from t10_portal)) = 0
   and position('"grade"' in (select doc::text from t10_portal)) = 0)::text, 'true');

-- ================================================================ CR marks table
select t10.as_user('cccccccc-0000-0000-0000-000000001001');
create temporary table t10_all as select public.get_all_assessment_marks() as doc;
select t10.eq('CR marks table omits the inactive account and lists active roll numbers',
  (select count(*)::text from t10_all, lateral jsonb_array_elements(doc) item), '5');
select t10.eq('CR sees another student mark by roll number only',
  (select item -> 'marks' -> 0 ->> 'score'
   from t10_all, lateral jsonb_array_elements(doc) item
   where item ->> 'rollNo' = '107126101'), '18.5');
select t10.eq('marks table exposes no name, email or auth identifier',
  (select bool_and(keys.key in ('rollNo', 'marks'))
   from t10_all, lateral jsonb_array_elements(doc) item,
        lateral jsonb_object_keys(item) keys(key))::text, 'true');

-- ================================================================ config save closes windows
select public.set_subject_window('CT1', 'Linear Algebra & Calculus', true);
select public.update_assessment_courses('CT1', '[{"course":"Physics","max_score":20}]'::jsonb);
select t10.eq('saving the subject config closes every CT1 subject window',
  (select count(*)::text from public.assessment_subject_windows
   where assessment = 'CT1' and is_open), '0');
select t10.eq('the other stage window stays independently open',
  (select count(*)::text from public.assessment_subject_windows
   where assessment = 'CT2' and is_open), '1');

select t10.eq('the new RPCs are security definer with an empty search_path',
  (select count(*)::text from pg_proc
   where proname in ('set_subject_window', 'submit_subject_mark', 'get_my_result_portal', 'get_all_assessment_marks')
     and prosecdef and proconfig = array['search_path=""']), '4');

rollback;
