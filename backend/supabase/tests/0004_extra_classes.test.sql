-- Tests for 0004_extra_classes.sql. Independent transaction and fixtures;
-- everything, including these helpers, is rolled back at the end.

begin;

create schema t4;
grant usage on schema t4 to anon, authenticated;

create function t4.eq(label text, got text, want text) returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'FAIL %: got [%] expected [%]', label, got, want;
  end if;
  raise notice 'PASS  %', label;
end $$;

create function t4.blocked(label text, stmt text, want_state text default null) returns void language plpgsql as $$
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

create function t4.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  execute 'set local role authenticated';
end $$;

create function t4.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
end $$;

-- Two CRs prove that deletion is role-based rather than creator-based.
insert into auth.users (id, email, encrypted_password) values
  ('cccccccc-0000-0000-0000-000000000041', '107125000@iceb.local', 'hash-cr-4'),
  ('cccccccc-0000-0000-0000-000000000042', '107125003@iceb.local', 'hash-other-cr-4'),
  ('aaaaaaaa-0000-0000-0000-000000000041', '107125001@iceb.local', 'hash-asha-4');
insert into public.profiles (id, roll_no, display_name, role) values
  ('cccccccc-0000-0000-0000-000000000041', '107125000', 'Class Rep', 'cr'),
  ('cccccccc-0000-0000-0000-000000000042', '107125003', 'Other Rep', 'cr'),
  ('aaaaaaaa-0000-0000-0000-000000000041', '107125001', 'Asha', 'student');

-- Friday, 2026-12-04 is the initial public schedule fixture.
insert into public.extra_classes (date, course, start_time, end_time, note, created_by)
values ('2026-12-04', 'Physics', '08:30', '09:20', 'Seed note',
  'cccccccc-0000-0000-0000-000000000041');

select t4.eq('extra class gets an id and creation timestamp',
  (select count(*)::text from public.extra_classes
   where id is not null and created_at is not null), '1');
select t4.eq('tracker_only defaults to false',
  (select tracker_only::text from public.extra_classes where course = 'Physics'), 'false');
select t4.eq('private audit fixture records its creator',
  (select created_by::text from public.extra_classes where course = 'Physics'),
  'cccccccc-0000-0000-0000-000000000041');

-- ================================================================ anonymous schedule access
select t4.as_anon();
select t4.eq('anonymous can read the complete public schedule projection',
  (select count(*)::text from (
     select id, date, course, start_time, end_time, note, tracker_only
     from public.extra_classes
   ) as schedule), '1');
select t4.eq('anonymous reads schedule values including tracker_only',
  (select count(*)::text from public.extra_classes
   where date = '2026-12-04' and course = 'Physics'
     and start_time = '08:30' and end_time = '09:20'
     and note = 'Seed note' and not tracker_only), '1');
select t4.blocked('anonymous wildcard read cannot expose audit columns',
  $$select * from public.extra_classes$$, '42501');
select t4.blocked('anonymous cannot read created_by',
  $$select created_by from public.extra_classes$$, '42501');
select t4.blocked('anonymous cannot read created_at',
  $$select created_at from public.extra_classes$$, '42501');
select t4.blocked('anonymous cannot directly insert an extra class',
  $$insert into public.extra_classes(date, course, start_time, end_time)
    values ('2026-12-07', 'Denied', '08:00', '09:00')$$, '42501');
select t4.blocked('anonymous cannot directly update an extra class',
  $$update public.extra_classes set note = 'hacked' where course = 'Physics'$$, '42501');
select t4.blocked('anonymous cannot directly delete an extra class',
  $$delete from public.extra_classes where course = 'Physics'$$, '42501');
select t4.blocked('anonymous has no execute grant on the add RPC',
  $$select public.add_extra_class('2026-12-07', 'Denied', '08:00', '09:00', null, false)$$, '42501');
select t4.blocked('anonymous has no execute grant on the delete RPC',
  $$select public.delete_extra_class((select id from public.extra_classes where course = 'Physics'))$$, '42501');

-- ================================================================ student schedule access and write denial
reset role;
select t4.as_user('aaaaaaaa-0000-0000-0000-000000000041');
select t4.eq('authenticated student can read the public schedule projection',
  (select count(*)::text from (
     select id, date, course, start_time, end_time, note, tracker_only
     from public.extra_classes
   ) as schedule), '1');
select t4.blocked('student wildcard read cannot expose audit columns',
  $$select * from public.extra_classes$$, '42501');
select t4.blocked('student cannot read created_by',
  $$select created_by from public.extra_classes$$, '42501');
select t4.blocked('student cannot read created_at',
  $$select created_at from public.extra_classes$$, '42501');
select t4.blocked('student cannot directly insert an extra class',
  $$insert into public.extra_classes(date, course, start_time, end_time)
    values ('2026-12-07', 'Denied', '08:00', '09:00')$$, '42501');
select t4.blocked('student cannot directly update an extra class',
  $$update public.extra_classes set note = 'hacked' where course = 'Physics'$$, '42501');
select t4.blocked('student cannot directly delete an extra class',
  $$delete from public.extra_classes where course = 'Physics'$$, '42501');
select t4.blocked('student RPC authorization fails before data validation',
  $$select public.add_extra_class(null::date, 'Denied', '08:00', '09:00', null, false)$$, '42501');
select t4.blocked('student cannot delete through the RPC',
  $$select public.delete_extra_class((select id from public.extra_classes where course = 'Physics'))$$, '42501');

reset role;
select t4.eq('all anonymous and student write attempts left the schedule intact',
  (select count(*)::text || ':' || min(note) from public.extra_classes), '1:Seed note');

-- ================================================================ CR direct DML stays denied
select t4.as_user('cccccccc-0000-0000-0000-000000000041');
select t4.blocked('CR cannot bypass the add RPC with direct INSERT',
  $$insert into public.extra_classes(date, course, start_time, end_time)
    values ('2026-12-07', 'Direct CR write', '08:00', '09:00')$$, '42501');
select t4.blocked('CR cannot bypass the RPC with direct UPDATE',
  $$update public.extra_classes set note = 'hacked' where course = 'Physics'$$, '42501');
select t4.blocked('CR cannot bypass the RPC with direct DELETE',
  $$delete from public.extra_classes where course = 'Physics'$$, '42501');
select t4.blocked('CR also receives schedule columns only',
  $$select created_by from public.extra_classes$$, '42501');

-- Saturday and Sunday additions prove that scheduling is not weekday-limited.
select t4.eq('CR can add a Saturday class with normalized NULL tracker flag',
  (public.add_extra_class(
    '2026-12-05', '  Quantum Mechanics  ', '10:00', '11:30',
    '  Bring notes  ', null
  ) is not null)::text, 'true');
select t4.eq('CR can add a Sunday tracker-only class',
  (public.add_extra_class(
    '2026-12-06', '  Attendance Sync  ', '18:00', '19:00', '   ', true
  ) is not null)::text, 'true');

reset role;
select t4.eq('Saturday class stores trimmed course and note and false tracker flag',
  (select course || ':' || note || ':' || tracker_only::text
   from public.extra_classes where date = '2026-12-05'),
  'Quantum Mechanics:Bring notes:false');
select t4.eq('RPC stores the authenticated CR as creator',
  (select created_by::text from public.extra_classes where course = 'Quantum Mechanics'),
  'cccccccc-0000-0000-0000-000000000041');
select t4.eq('Sunday tracker flag is preserved and blank note is normalized',
  (select tracker_only::text || ':' || coalesce(note, '<null>') || ':' || course
   from public.extra_classes where date = '2026-12-06'),
  'true:<null>:Attendance Sync');

select t4.as_anon();
select t4.eq('new CR-created classes immediately appear in anonymous schedule reads',
  (select count(*)::text from public.extra_classes), '3');
select t4.eq('public readers can identify attendance-only slots',
  (select count(*)::text from public.extra_classes where tracker_only), '1');

-- ================================================================ RPC validation and uniqueness
reset role;
select t4.as_user('cccccccc-0000-0000-0000-000000000041');
select t4.blocked('add RPC rejects a NULL date',
  $$select public.add_extra_class(null::date, 'Valid', '08:00', '09:00', null, false)$$, '22023');
select t4.blocked('add RPC rejects a NULL course',
  $$select public.add_extra_class('2026-12-07', null::text, '08:00', '09:00', null, false)$$, '22023');
select t4.blocked('add RPC rejects a blank course after trimming',
  $$select public.add_extra_class('2026-12-07', '    ', '08:00', '09:00', null, false)$$, '22023');
select t4.blocked('add RPC rejects a course longer than 80 trimmed characters',
  $$select public.add_extra_class('2026-12-07', repeat('x', 81), '08:00', '09:00', null, false)$$, '22023');
select t4.blocked('add RPC rejects a note longer than 200 trimmed characters',
  $$select public.add_extra_class('2026-12-07', 'Valid', '08:00', '09:00', repeat('n', 201), false)$$, '22023');
select t4.blocked('add RPC rejects a NULL start time',
  $$select public.add_extra_class('2026-12-07', 'Valid', null::time, '09:00', null, false)$$, '22023');
select t4.blocked('add RPC rejects a NULL end time',
  $$select public.add_extra_class('2026-12-07', 'Valid', '08:00', null::time, null, false)$$, '22023');
select t4.blocked('add RPC rejects equal start and end times',
  $$select public.add_extra_class('2026-12-07', 'Valid', '08:00', '08:00', null, false)$$, '22023');
select t4.blocked('add RPC rejects an end before the start',
  $$select public.add_extra_class('2026-12-07', 'Valid', '09:00', '08:00', null, false)$$, '22023');
select t4.blocked('add RPC rejects fractional-minute start times',
  $$select public.add_extra_class('2026-12-07', 'Valid', '08:00:30', '09:00', null, false)$$, '22023');
select t4.blocked('add RPC rejects fractional-minute end times',
  $$select public.add_extra_class('2026-12-07', 'Valid', '08:00', '09:00:30', null, false)$$, '22023');
select t4.blocked('add RPC rejects newlines in a course session ID',
  $$select public.add_extra_class('2026-12-07', E'Invalid\nCourse', '08:00', '09:00', null, false)$$, '22023');
select t4.blocked('normalized date course and start time are unique',
  $$select public.add_extra_class(
    '2026-12-05', '  Quantum Mechanics  ', '10:00', '12:00', 'duplicate', false
  )$$, '23505');
reset role;
select t4.eq('all rejected additions were atomic',
  (select count(*)::text from public.extra_classes), '3');

-- ================================================================ deletion is CR-only, cross-creator, and idempotent
select t4.as_user('cccccccc-0000-0000-0000-000000000042');
select public.delete_extra_class(
  (select id from public.extra_classes where course = 'Quantum Mechanics')
);
reset role;
select t4.eq('another CR can delete a record created by the first CR',
  (select count(*)::text from public.extra_classes where course = 'Quantum Mechanics'), '0');
select t4.eq('other CR deletion left the remaining records untouched',
  (select count(*)::text from public.extra_classes), '2');

select t4.as_user('cccccccc-0000-0000-0000-000000000042');
select public.delete_extra_class(
  (select id from public.extra_classes where course = 'Quantum Mechanics')
);
select public.delete_extra_class(null::uuid);
select public.delete_extra_class('dddddddd-0000-0000-0000-000000000044');
reset role;
select t4.eq('repeated, NULL, and missing-ID deletes are harmless no-ops',
  (select count(*)::text from public.extra_classes), '2');

-- ================================================================ existing official attendance RPC regression
select t4.as_user('cccccccc-0000-0000-0000-000000000042');
select t4.eq('official attendance save still works after the extra-class migration',
  public.set_session_attendance(
    '2026-12-04|08:30|Physics',
    array['aaaaaaaa-0000-0000-0000-000000000041']::uuid[]
  )::text, '3');
select t4.eq('official roster RPC still returns the complete roster',
  (select count(*)::text
   from public.get_session_attendance('2026-12-04|08:30|Physics')), '3');

-- ================================================================ audit FK retention
reset role;
delete from auth.users where id = 'cccccccc-0000-0000-0000-000000000041';
select t4.eq('deleting the creator retains schedules and clears private audit FKs',
  (select count(*)::text from public.extra_classes where created_by is null), '2');
select t4.eq('unauthorized delete targets still retain their original schedule data',
  (select count(*)::text from public.extra_classes
   where course = 'Physics' and note = 'Seed note'
      or course = 'Attendance Sync' and tracker_only), '2');

select pg_catalog.set_config('request.jwt.claim.sub', '', true);
do $$ begin raise notice 'ALL EXTRA CLASS TESTS PASSED'; end $$;
rollback;
