-- Tests for 0011_cr_edit_student_marks.sql. Fixtures and assertions roll back.

begin;

create schema t11;
grant usage on schema t11 to anon, authenticated, service_role;

create function t11.eq(label text, got text, want text) returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'FAIL %: got [%] expected [%]', label, got, want;
  end if;
  raise notice 'PASS  %', label;
end $$;

create function t11.blocked(label text, stmt text, want_state text default null) returns void language plpgsql as $$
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

create function t11.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  execute 'set local role authenticated';
end $$;

create function t11.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
end $$;

create function t11.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role service_role';
end $$;

-- ================================================================ fixtures
insert into auth.users (id, email, encrypted_password) values
  ('cccccccc-0000-0000-0000-000000001101', '107127100@iceb.local', 'hash-cr-11'),
  ('aaaaaaaa-0000-0000-0000-000000001102', '107127101@iceb.local', 'hash-a-11'),
  ('bbbbbbbb-0000-0000-0000-000000001103', '107127102@iceb.local', 'hash-b-11'),
  ('11111111-0000-0000-0000-000000001104', '107127103@iceb.local', 'hash-inactive-11'),
  ('ffffffff-0000-0000-0000-000000001105', '107127104@iceb.local', 'hash-no-profile-11');

insert into public.profiles (id, roll_no, role, is_active) values
  ('cccccccc-0000-0000-0000-000000001101', '107127100', 'cr', true),
  ('aaaaaaaa-0000-0000-0000-000000001102', '107127101', 'student', true),
  ('bbbbbbbb-0000-0000-0000-000000001103', '107127102', 'student', true),
  ('11111111-0000-0000-0000-000000001104', '107127103', 'student', false);

-- ================================================================ privileges
select t11.as_anon();
select t11.blocked('anonymous cannot edit a student mark',
  $$select public.set_student_mark('107127101', 'CT1', 'Physics', 10)$$, '42501');

select t11.as_user('aaaaaaaa-0000-0000-0000-000000001102');
select t11.blocked('a student cannot edit another student mark',
  $$select public.set_student_mark('107127102', 'CT1', 'Physics', 10)$$, '42501');
select t11.blocked('a student cannot even call the edit RPC for themself',
  $$select public.set_student_mark('107127101', 'CT1', 'Physics', 10)$$, '42501');

select t11.as_user('cccccccc-0000-0000-0000-000000001101');
select t11.eq('every subject window can stay closed while the CR corrects marks',
  (select count(*)::text from public.assessment_subject_windows where is_open), '0');

-- ================================================================ edit flow
select public.set_student_mark('107127101', 'CT1', 'Physics', 18.5);
select t11.as_service();
select t11.eq('CR can insert a mark for a student who had not submitted',
  (select score::text from public.assessment_marks
   where user_id = 'aaaaaaaa-0000-0000-0000-000000001102'
     and assessment = 'CT1' and course = 'Physics'), '18.5');

select t11.as_user('aaaaaaaa-0000-0000-0000-000000001102');
select t11.eq('the student portal immediately reflects the CR-entered mark and cohort',
  (select ((item -> 'stages' -> 'CT1') ->> 'score') || ':' ||
          ((item -> 'stages' -> 'CT1') ->> 'studentCount') || ':' ||
          ((item -> 'stages' -> 'CT1') ->> 'median')
   from public.get_my_result_portal() doc,
        lateral jsonb_array_elements(doc -> 'subjects') item
   where item ->> 'course' = 'Physics'), '18.5:1:18.50');

select t11.as_user('cccccccc-0000-0000-0000-000000001101');
select public.set_student_mark(' 107127101 ', 'CT1', 'Physics', 20);
select t11.as_service();
select t11.eq('CR can correct an existing mark and surrounding roll spaces are trimmed',
  (select score::text || ':' || (select count(*)::text from public.assessment_marks
     where user_id = 'aaaaaaaa-0000-0000-0000-000000001102')
   from public.assessment_marks
   where user_id = 'aaaaaaaa-0000-0000-0000-000000001102'
     and assessment = 'CT1' and course = 'Physics'), '20:1');

select t11.as_user('cccccccc-0000-0000-0000-000000001101');
select t11.blocked('a score above the current maximum is refused',
  $$select public.set_student_mark('107127101', 'CT1', 'Physics', 20.5)$$, '22023');
select t11.blocked('a negative score is refused',
  $$select public.set_student_mark('107127101', 'CT1', 'Physics', -1)$$, '22023');
select t11.as_service();
select t11.eq('refused edits leave the corrected mark untouched',
  (select score::text from public.assessment_marks
   where user_id = 'aaaaaaaa-0000-0000-0000-000000001102'
     and assessment = 'CT1' and course = 'Physics'), '20');

select t11.as_user('cccccccc-0000-0000-0000-000000001101');

select t11.blocked('an unknown roll number is refused without creating a row',
  $$select public.set_student_mark('NOBODY999', 'CT1', 'Physics', 10)$$, '22023');
select t11.blocked('an inactive student cannot be edited',
  $$select public.set_student_mark('107127103', 'CT1', 'Physics', 10)$$, '22023');
select t11.blocked('an inactive subject cannot receive a mark',
  $$select public.set_student_mark('107127101', 'CT1', 'Chemistry', 10)$$, '22023');
select t11.blocked('an unknown assessment is refused',
  $$select public.set_student_mark('107127101', 'MIDSEM', 'Physics', 10)$$, '22023');
select t11.blocked('the edit RPC has no UUID impersonation argument',
  $$select public.set_student_mark('107127101', 'CT1', 'Physics', 10, 'aaaaaaaa-0000-0000-0000-000000001103'::uuid)$$, '42883');

select t11.as_service();
select t11.eq('all rejected attempts created no extra marks',
  (select count(*)::text from public.assessment_marks
   where user_id in (
     'aaaaaaaa-0000-0000-0000-000000001102',
     'bbbbbbbb-0000-0000-0000-000000001103',
     '11111111-0000-0000-0000-000000001104'
   )), '1');

select t11.as_user('cccccccc-0000-0000-0000-000000001101');
select public.set_student_mark('107127101', 'CT1', 'Physics', null);
select t11.as_service();
select t11.eq('a null score clears only that student subject mark',
  (select count(*)::text from public.assessment_marks
   where user_id = 'aaaaaaaa-0000-0000-0000-000000001102'), '0');

select t11.as_user('aaaaaaaa-0000-0000-0000-000000001102');
select t11.eq('the cleared mark disappears from the student portal',
  (select coalesce(((item -> 'stages' -> 'CT1') ->> 'score'), '<null>') || ':' ||
          coalesce(((item -> 'stages' -> 'CT1') ->> 'studentCount'), '<null>')
   from public.get_my_result_portal() doc,
        lateral jsonb_array_elements(doc -> 'subjects') item
   where item ->> 'course' = 'Physics'), '<null>:0');

select t11.as_user('cccccccc-0000-0000-0000-000000001101');
select t11.eq('the edit RPC is security definer with an empty search_path and no UUID argument',
  (select (prosecdef and proconfig = array['search_path=""']::text[]
           and oidvectortypes(proargtypes) = 'text, text, text, numeric')::text
   from pg_proc
   where proname = 'set_student_mark'
     and pronamespace = 'public'::regnamespace), 'true');

select t11.blocked('the CR still cannot bypass the RPC with a direct table write',
  $$insert into public.assessment_marks (user_id, assessment, course, score)
    values ('aaaaaaaa-0000-0000-0000-000000001102', 'CT2', 'Physics', 10)$$, '42501');

select t11.as_user('ffffffff-0000-0000-0000-000000001105');
select t11.blocked('an auth user without a profile cannot edit marks',
  $$select public.set_student_mark('107127101', 'CT1', 'Physics', 10)$$, '42501');

rollback;
