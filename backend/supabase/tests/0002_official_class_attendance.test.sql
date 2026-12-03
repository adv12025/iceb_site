-- Tests for 0002_official_class_attendance.sql. Independent transaction and fixtures;
-- everything, including these helpers, is rolled back at the end.

begin;

create schema t2;
grant usage on schema t2 to anon, authenticated;

create function t2.eq(label text, got text, want text) returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'FAIL %: got [%] expected [%]', label, got, want;
  end if;
  raise notice 'PASS  %', label;
end $$;

create function t2.blocked(label text, stmt text, want_state text default null) returns void language plpgsql as $$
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

create function t2.rows(stmt text) returns int language plpgsql as $$
declare n int;
begin execute stmt; get diagnostics n = row_count; return n; end $$;

create function t2.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  execute 'set local role authenticated';
end $$;

create function t2.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
end $$;

-- CR is deliberately part of the roster. Asha and Ravi are ordinary students.
insert into auth.users (id, email, encrypted_password) values
  ('cccccccc-0000-0000-0000-000000000001', '107125000@iceb.local', 'hash-cr'),
  ('aaaaaaaa-0000-0000-0000-000000000011', '107125001@iceb.local', 'hash-asha'),
  ('bbbbbbbb-0000-0000-0000-000000000012', '107125002@iceb.local', 'hash-ravi');
insert into public.profiles (id, roll_no, display_name, role) values
  ('cccccccc-0000-0000-0000-000000000001', '107125000', 'Class Rep', 'cr'),
  ('aaaaaaaa-0000-0000-0000-000000000011', '107125001', 'Asha', 'student'),
  ('bbbbbbbb-0000-0000-0000-000000000012', '107125002', null, 'student');

-- Two private marks in the target session will be replaced. Marks in another
-- session are private and must neither leak through the RPC nor be rewritten.
insert into public.attendance_marks (user_id, session_id, status) values
  ('cccccccc-0000-0000-0000-000000000001', '2026-10-09|08:30|Physics', 'X'),
  ('aaaaaaaa-0000-0000-0000-000000000011', '2026-10-09|08:30|Physics', 'P'),
  ('aaaaaaaa-0000-0000-0000-000000000011', '2026-10-09|09:20|Mathematics', 'A'),
  ('bbbbbbbb-0000-0000-0000-000000000012', '2026-10-09|09:20|Mathematics', 'P');

-- ================================================================ defaults and read privacy
select t2.eq('new marks default to unofficial',
  (select count(*)::text from public.attendance_marks where not is_official), '4');
select t2.eq('new marks have no recorder by default',
  (select count(*)::text from public.attendance_marks where recorded_by is null), '4');

select t2.as_user('cccccccc-0000-0000-0000-000000000001');
select t2.eq('roster read includes every profile in roll order and hides private statuses',
  (select string_agg(
     roll_no || '|' || coalesce(display_name, '<none>') || '|' || coalesce(status::text, '-') || '|' || is_official::text,
     ','
   ) from public.get_session_attendance('2026-10-09|09:20|Mathematics')),
  '107125000|Class Rep|-|false,107125001|Asha|-|false,107125002|<none>|-|false');
select t2.eq('CR direct table access is still limited to the CR''s own rows',
  (select count(*)::text from public.attendance_marks), '1');

-- ================================================================ RPC authorization
reset role;
select t2.as_user('aaaaaaaa-0000-0000-0000-000000000011');
select t2.blocked('student cannot read the official roster',
  $$select * from public.get_session_attendance('2026-10-09|08:30|Physics')$$, '42501');
select t2.blocked('student cannot save official attendance',
  $$select public.set_session_attendance('2026-10-09|08:30|Physics', null::uuid[])$$, '42501');
select t2.blocked('authorization is checked before session validation',
  $$select public.set_session_attendance('bad session', null::uuid[])$$, '42501');

reset role;
select t2.as_anon();
select t2.blocked('anonymous cannot read the official roster',
  $$select * from public.get_session_attendance('2026-10-09|08:30|Physics')$$, '42501');
select t2.blocked('anonymous cannot save official attendance',
  $$select public.set_session_attendance('2026-10-09|08:30|Physics', null::uuid[])$$, '42501');

-- ================================================================ validation is atomic
reset role;
select t2.as_user('cccccccc-0000-0000-0000-000000000001');
select t2.blocked('roster read rejects a malformed session',
  $$select * from public.get_session_attendance('2026-10-09|08:30|')$$, '22023');
select t2.blocked('save rejects a malformed session',
  $$select public.set_session_attendance('2026-10-09|08:30|', null::uuid[])$$, '22023');
select t2.blocked('save rejects a null session',
  $$select public.set_session_attendance(null::text, null::uuid[])$$, '22023');
select t2.blocked('save rejects an unknown absent user',
  $$select public.set_session_attendance(
    '2026-10-09|08:30|Physics',
    array['aaaaaaaa-0000-0000-0000-000000000011', 'dddddddd-0000-0000-0000-000000000099']::uuid[]
  )$$, '22023');
select t2.blocked('save rejects a null entry in the absent list',
  $$select public.set_session_attendance(
    '2026-10-09|08:30|Physics',
    array['aaaaaaaa-0000-0000-0000-000000000011', null]::uuid[]
  )$$, '22023');
reset role;
select t2.eq('failed validation leaves every mark unchanged',
  (select count(*)::text from public.attendance_marks where not is_official), '4');
select t2.eq('failed validation creates no official target rows',
  (select count(*)::text from public.attendance_marks
   where session_id = '2026-10-09|08:30|Physics' and is_official), '0');

-- ================================================================ first full save
select t2.as_user('cccccccc-0000-0000-0000-000000000001');
select t2.eq('save affects one row for every profile including the CR',
  public.set_session_attendance(
    '2026-10-09|08:30|Physics',
    array['aaaaaaaa-0000-0000-0000-000000000011']::uuid[]
  )::text, '3');
reset role;
select t2.eq('official save marks selected student A and everyone else P',
  (select string_agg(roll_no || ':' || status::text, ',' order by roll_no)
   from public.profiles profile
   join public.attendance_marks mark on mark.user_id = profile.id
   where session_id = '2026-10-09|08:30|Physics'),
  '107125000:P,107125001:A,107125002:P');
select t2.eq('all target rows are now official, including replaced self marks',
  (select count(*)::text from public.attendance_marks
   where session_id = '2026-10-09|08:30|Physics' and is_official), '3');
select t2.eq('no unofficial target rows remain',
  (select count(*)::text from public.attendance_marks
   where session_id = '2026-10-09|08:30|Physics' and not is_official), '0');
select t2.eq('every official row records the submitting CR',
  (select count(*)::text from public.attendance_marks
   where session_id = '2026-10-09|08:30|Physics'
     and recorded_by = 'cccccccc-0000-0000-0000-000000000001'), '3');
select t2.as_user('cccccccc-0000-0000-0000-000000000001');
select t2.eq('roster RPC returns full saved attendance in roll order',
  (select string_agg(roll_no || ':' || status::text || ':' || is_official::text, ',')
   from public.get_session_attendance('2026-10-09|08:30|Physics')),
  '107125000:P:true,107125001:A:true,107125002:P:true');
reset role;
select t2.eq('private marks in other sessions are not changed',
  (select string_agg(user_id::text || ':' || status::text || ':' || is_official::text, ',' order by user_id)
   from public.attendance_marks where session_id = '2026-10-09|09:20|Mathematics'),
  'aaaaaaaa-0000-0000-0000-000000000011:A:false,bbbbbbbb-0000-0000-0000-000000000012:P:false');

-- ================================================================ official rows are locked to students
reset role;
select t2.as_user('aaaaaaaa-0000-0000-0000-000000000011');
select t2.eq('student can still SELECT her official row and audit fields',
  (select status::text || ':' || is_official::text || ':' || recorded_by::text
   from public.attendance_marks where session_id = '2026-10-09|08:30|Physics'),
  'A:true:cccccccc-0000-0000-0000-000000000001');
select t2.eq('student cannot UPDATE an official row',
  t2.rows($$update public.attendance_marks set status = 'P'
    where session_id = '2026-10-09|08:30|Physics'$$)::text, '0');
select t2.eq('student cannot DELETE an official row',
  t2.rows($$delete from public.attendance_marks
    where session_id = '2026-10-09|08:30|Physics'$$)::text, '0');
select t2.eq('student cannot clear the official lock',
  t2.rows($$update public.attendance_marks set is_official = false
    where session_id = '2026-10-09|08:30|Physics'$$)::text, '0');
select t2.eq('student cannot erase the official recorder',
  t2.rows($$update public.attendance_marks set recorded_by = null
    where session_id = '2026-10-09|08:30|Physics'$$)::text, '0');
select t2.blocked('student cannot INSERT a spoofed official row',
  $$insert into public.attendance_marks(session_id, status, is_official)
    values ('2026-10-10|08:30|Chemistry', 'P', true)$$, '42501');

-- Ordinary self-service remains available, but an unofficial row cannot be promoted.
select t2.eq('student can still INSERT an unofficial mark',
  t2.rows($$insert into public.attendance_marks(session_id, status)
    values ('2026-10-10|08:30|Chemistry', 'P')$$)::text, '1');
select t2.eq('student self-service insert uses unofficial defaults',
  (select is_official::text || ':' || coalesce(recorded_by::text, '<none>')
   from public.attendance_marks where session_id = '2026-10-10|08:30|Chemistry'),
  'false:<none>');
select t2.blocked('student cannot turn a self-service row official',
  $$update public.attendance_marks set is_official = true, recorded_by = auth.uid()
    where session_id = '2026-10-10|08:30|Chemistry'$$, '42501');
select t2.eq('student can still UPDATE an unofficial mark',
  t2.rows($$update public.attendance_marks set status = 'A'
    where session_id = '2026-10-10|08:30|Chemistry'$$)::text, '1');
select t2.eq('student can still DELETE an unofficial mark',
  t2.rows($$delete from public.attendance_marks
    where session_id = '2026-10-10|08:30|Chemistry'$$)::text, '1');

reset role;
select t2.eq('all attempted student edits left the official row intact',
  (select status::text || ':' || is_official::text || ':' || recorded_by::text
   from public.attendance_marks
   where user_id = 'aaaaaaaa-0000-0000-0000-000000000011'
     and session_id = '2026-10-09|08:30|Physics'),
  'A:true:cccccccc-0000-0000-0000-000000000001');

-- ================================================================ corrections and null absent list
select t2.as_user('cccccccc-0000-0000-0000-000000000001');
select t2.eq('re-saving a correction replaces the full roster',
  public.set_session_attendance(
    '2026-10-09|08:30|Physics',
    array['bbbbbbbb-0000-0000-0000-000000000012']::uuid[]
  )::text, '3');
select t2.eq('correction moves A to the newly selected student',
  (select string_agg(roll_no || ':' || status::text, ',')
   from public.get_session_attendance('2026-10-09|08:30|Physics')),
  '107125000:P,107125001:P,107125002:A');

select t2.eq('NULL absent list still saves every profile',
  public.set_session_attendance('2026-10-09|08:30|Physics', null::uuid[])::text, '3');
select t2.eq('NULL absent list means everyone is present',
  (select string_agg(roll_no || ':' || status::text || ':' || is_official::text, ',')
   from public.get_session_attendance('2026-10-09|08:30|Physics')),
  '107125000:P:true,107125001:P:true,107125002:P:true');

select t2.blocked('unknown ID cannot partially overwrite an existing official save',
  $$select public.set_session_attendance(
    '2026-10-09|08:30|Physics',
    array['aaaaaaaa-0000-0000-0000-000000000011', 'dddddddd-0000-0000-0000-000000000099']::uuid[]
  )$$, '22023');
select t2.blocked('malformed session cannot overwrite an existing official save',
  $$select public.set_session_attendance('not a session', null::uuid[])$$, '22023');
reset role;
select t2.eq('failed re-saves leave all official statuses and audit fields unchanged',
  (select count(*)::text from public.attendance_marks
   where session_id = '2026-10-09|08:30|Physics'
     and status = 'P' and is_official
     and recorded_by = 'cccccccc-0000-0000-0000-000000000001'), '3');
select t2.eq('private marks still survive all official saves',
  (select count(*)::text from public.attendance_marks
   where session_id = '2026-10-09|09:20|Mathematics' and not is_official), '2');

-- The self-service cap cannot be used by one student to veto a whole-class
-- official insert or correction (the INSERT trigger runs before ON CONFLICT).
reset role;
insert into public.attendance_marks (user_id, session_id, status)
  select 'aaaaaaaa-0000-0000-0000-000000000011',
    '2027-01-01|08:30|Cap filler ' || g, 'P'
  from generate_series(1, 598) g;
select t2.eq('student fixture reaches the 600-row self-service cap',
  (select count(*)::text from public.attendance_marks
    where user_id = 'aaaaaaaa-0000-0000-0000-000000000011'), '600');
select t2.as_user('aaaaaaaa-0000-0000-0000-000000000011');
select t2.blocked('the cap still blocks another self-service row',
  $$insert into public.attendance_marks(session_id, status)
    values ('2027-02-02|08:30|One too many', 'P')$$, '54000');
select t2.as_user('cccccccc-0000-0000-0000-000000000001');
select t2.eq('new official class save still works when one student is at the cap',
  public.set_session_attendance(
    '2026-10-15|08:30|Physics',
    array['aaaaaaaa-0000-0000-0000-000000000011']::uuid[]
  )::text, '3');
select t2.eq('official insertion above the self-service cap is correctly marked absent',
  (select status::text from public.get_session_attendance('2026-10-15|08:30|Physics')
    where user_id = 'aaaaaaaa-0000-0000-0000-000000000011'), 'A');
select t2.eq('correcting an official row also works above the cap',
  public.set_session_attendance('2026-10-15|08:30|Physics', null::uuid[])::text, '3');
reset role;
select t2.eq('official correction does not duplicate the capped student row',
  (select count(*)::text || ':' || max(status::text) from public.attendance_marks
    where user_id = 'aaaaaaaa-0000-0000-0000-000000000011'
      and session_id = '2026-10-15|08:30|Physics'), '1:P');

-- Deleting the recorder preserves other students' records but clears the audit FK.
reset role;
delete from auth.users where id = 'cccccccc-0000-0000-0000-000000000001';
select t2.eq('recorded_by is set null when the recorder account is deleted from both official sessions',
  (select count(*)::text from public.attendance_marks
   where session_id in ('2026-10-09|08:30|Physics', '2026-10-15|08:30|Physics') and recorded_by is null), '4');

select pg_catalog.set_config('request.jwt.claim.sub', '', true);
do $$ begin raise notice 'ALL OFFICIAL ATTENDANCE TESTS PASSED'; end $$;
rollback;
