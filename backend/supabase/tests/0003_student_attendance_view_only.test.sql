-- Tests for 0003_student_attendance_view_only.sql. Independent transaction and fixtures;
-- everything, including these helpers, is rolled back at the end.

begin;

create schema t3;
grant usage on schema t3 to anon, authenticated;

create function t3.eq(label text, got text, want text) returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'FAIL %: got [%] expected [%]', label, got, want;
  end if;
  raise notice 'PASS  %', label;
end $$;

create function t3.blocked(label text, stmt text, want_state text default null) returns void language plpgsql as $$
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

create function t3.rows(stmt text) returns int language plpgsql as $$
declare n int;
begin execute stmt; get diagnostics n = row_count; return n; end $$;

create function t3.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  execute 'set local role authenticated';
end $$;

create function t3.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
end $$;

-- CR is part of the roster. The students' existing unofficial marks simulate
-- self-service rows created before attendance became completely view-only.
insert into auth.users (id, email, encrypted_password) values
  ('cccccccc-0000-0000-0000-000000000003', '107125000@iceb.local', 'hash-cr-3'),
  ('aaaaaaaa-0000-0000-0000-000000000031', '107125001@iceb.local', 'hash-asha-3'),
  ('bbbbbbbb-0000-0000-0000-000000000032', '107125002@iceb.local', 'hash-ravi-3');
insert into public.profiles (id, roll_no, display_name, role) values
  ('cccccccc-0000-0000-0000-000000000003', '107125000', 'Class Rep', 'cr'),
  ('aaaaaaaa-0000-0000-0000-000000000031', '107125001', 'Asha', 'student'),
  ('bbbbbbbb-0000-0000-0000-000000000032', '107125002', null, 'student');
insert into public.attendance_marks (user_id, session_id, status) values
  ('aaaaaaaa-0000-0000-0000-000000000031', '2026-10-09|08:30|Physics', 'P'),
  ('aaaaaaaa-0000-0000-0000-000000000031', '2026-10-09|09:20|Mathematics', 'A'),
  ('bbbbbbbb-0000-0000-0000-000000000032', '2026-10-09|08:30|Physics', 'P'),
  ('bbbbbbbb-0000-0000-0000-000000000032', '2026-10-09|09:20|Mathematics', 'P');
insert into public.attendance_settings (user_id, threshold) values
  ('bbbbbbbb-0000-0000-0000-000000000032', 90);

-- ================================================================ legacy reads and complete student write lockout
select t3.as_user('aaaaaaaa-0000-0000-0000-000000000031');
select t3.eq('student can still SELECT both of her legacy unofficial rows',
  (select string_agg(session_id || ':' || status::text || ':' || is_official::text, ',' order by session_id)
   from public.attendance_marks),
  '2026-10-09|08:30|Physics:P:false,2026-10-09|09:20|Mathematics:A:false');
select t3.eq('student cannot read another student''s rows',
  (select count(*)::text from public.attendance_marks
   where user_id = 'bbbbbbbb-0000-0000-0000-000000000032'), '0');

select t3.blocked('student cannot INSERT even an unofficial self-service mark',
  $$insert into public.attendance_marks(session_id, status, is_official)
    values ('2026-10-10|08:30|Chemistry', 'P', false)$$, '42501');
select t3.blocked('student cannot UPDATE a legacy unofficial mark',
  $$update public.attendance_marks set status = 'P'
    where user_id = auth.uid() and session_id = '2026-10-09|09:20|Mathematics'$$, '42501');
select t3.blocked('student cannot DELETE a legacy unofficial mark',
  $$delete from public.attendance_marks
    where user_id = auth.uid() and session_id = '2026-10-09|09:20|Mathematics'$$, '42501');
select t3.blocked('student cannot promote a legacy unofficial mark to official',
  $$update public.attendance_marks set is_official = true, recorded_by = auth.uid()
    where user_id = auth.uid() and session_id = '2026-10-09|09:20|Mathematics'$$, '42501');
select t3.eq('refused student writes leave the legacy mark unchanged',
  (select status::text || ':' || is_official::text || ':' || coalesce(recorded_by::text, '<none>')
   from public.attendance_marks where session_id = '2026-10-09|09:20|Mathematics'),
  'A:false:<none>');

-- ================================================================ settings remain self-service and private
select t3.eq('student cannot read another student''s attendance settings',
  (select count(*)::text from public.attendance_settings), '0');
select t3.eq('student can still INSERT her own attendance settings',
  t3.rows($$insert into public.attendance_settings(threshold) values (70)$$)::text, '1');
select t3.eq('student can still UPDATE her own attendance settings',
  t3.rows($$update public.attendance_settings set threshold = 80 where user_id = auth.uid()$$)::text, '1');
select t3.eq('the student''s updated attendance setting is persisted',
  (select threshold::text from public.attendance_settings), '80');

-- ================================================================ students and anonymous visitors cannot use CR RPCs
select t3.blocked('student still cannot read the official roster RPC',
  $$select * from public.get_session_attendance('2026-10-09|08:30|Physics')$$, '42501');
select t3.blocked('student still cannot save official attendance through the RPC',
  $$select public.set_session_attendance('2026-10-09|08:30|Physics', null::uuid[])$$, '42501');

reset role;
select t3.as_anon();
select t3.blocked('anonymous cannot SELECT attendance marks',
  $$select * from public.attendance_marks$$, '42501');
select t3.blocked('anonymous cannot INSERT attendance marks',
  $$insert into public.attendance_marks(user_id, session_id, status)
    values ('aaaaaaaa-0000-0000-0000-000000000031', '2026-10-10|08:30|Chemistry', 'P')$$, '42501');
select t3.blocked('anonymous cannot UPDATE attendance marks',
  $$update public.attendance_marks set status = 'A'$$, '42501');
select t3.blocked('anonymous cannot DELETE attendance marks',
  $$delete from public.attendance_marks$$, '42501');
select t3.blocked('anonymous cannot read attendance settings',
  $$select * from public.attendance_settings$$, '42501');
select t3.blocked('anonymous cannot call the roster RPC',
  $$select * from public.get_session_attendance('2026-10-09|08:30|Physics')$$, '42501');
select t3.blocked('anonymous cannot call the official save RPC',
  $$select public.set_session_attendance('2026-10-09|08:30|Physics', null::uuid[])$$, '42501');

-- ================================================================ CR can still read, save, and correct official attendance
reset role;
select t3.as_user('cccccccc-0000-0000-0000-000000000003');
select t3.eq('CR roster RPC includes every student without leaking legacy statuses',
  (select string_agg(
     roll_no || '|' || coalesce(display_name, '<none>') || '|' || coalesce(status::text, '-') || '|' || is_official::text,
     ',' order by roll_no)
   from public.get_session_attendance('2026-10-09|08:30|Physics')),
  '107125000|Class Rep|-|false,107125001|Asha|-|false,107125002|<none>|-|false');
select t3.eq('CR can save official attendance despite revoked direct write grants',
  public.set_session_attendance(
    '2026-10-09|08:30|Physics',
    array['aaaaaaaa-0000-0000-0000-000000000031']::uuid[]
  )::text, '3');
select t3.eq('CR can read the first official save through the roster RPC',
  (select string_agg(roll_no || ':' || status::text || ':' || is_official::text, ',' order by roll_no)
   from public.get_session_attendance('2026-10-09|08:30|Physics')),
  '107125000:P:true,107125001:A:true,107125002:P:true');
select t3.eq('CR can correct the full official attendance save',
  public.set_session_attendance(
    '2026-10-09|08:30|Physics',
    array['bbbbbbbb-0000-0000-0000-000000000032']::uuid[]
  )::text, '3');
select t3.eq('CR can read the corrected official statuses',
  (select string_agg(roll_no || ':' || status::text || ':' || is_official::text, ',' order by roll_no)
   from public.get_session_attendance('2026-10-09|08:30|Physics')),
  '107125000:P:true,107125001:P:true,107125002:A:true');

-- The other legacy session is untouched by official saves and remains readable
-- but immutable to its student, just like newly created official rows.
select t3.as_user('aaaaaaaa-0000-0000-0000-000000000031');
select t3.eq('student can read her corrected official row and recorder',
  (select status::text || ':' || is_official::text || ':' || recorded_by::text
   from public.attendance_marks where session_id = '2026-10-09|08:30|Physics'),
  'P:true:cccccccc-0000-0000-0000-000000000003');
select t3.eq('unaffected legacy unofficial row is still retained and readable',
  (select status::text || ':' || is_official::text || ':' || coalesce(recorded_by::text, '<none>')
   from public.attendance_marks where session_id = '2026-10-09|09:20|Mathematics'),
  'A:false:<none>');
select t3.blocked('student cannot UPDATE an official row created by the CR',
  $$update public.attendance_marks set status = 'A'
    where session_id = '2026-10-09|08:30|Physics'$$, '42501');
select t3.blocked('student cannot DELETE an official row created by the CR',
  $$delete from public.attendance_marks
    where session_id = '2026-10-09|08:30|Physics'$$, '42501');

reset role;
select t3.eq('official saves preserved both legacy rows in the other session',
  (select count(*)::text || ':' || coalesce(bool_and(not is_official)::text, '<none>')
   from public.attendance_marks where session_id = '2026-10-09|09:20|Mathematics'), '2:true');
select t3.eq('all corrected official rows retain the CR recorder',
  (select count(*)::text from public.attendance_marks
   where session_id = '2026-10-09|08:30|Physics'
     and is_official and recorded_by = 'cccccccc-0000-0000-0000-000000000003'), '3');

select pg_catalog.set_config('request.jwt.claim.sub', '', true);
do $$ begin raise notice 'ALL STUDENT VIEW-ONLY ATTENDANCE TESTS PASSED'; end $$;
rollback;
