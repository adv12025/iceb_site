-- Tests for 0005_class_cancellations.sql. Independent transaction and fixtures;
-- everything, including these helpers, is rolled back at the end.

begin;

create schema t5;
grant usage on schema t5 to anon, authenticated;

create function t5.eq(label text, got text, want text) returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'FAIL %: got [%] expected [%]', label, got, want;
  end if;
  raise notice 'PASS  %', label;
end $$;

create function t5.blocked(label text, stmt text, want_state text default null) returns void language plpgsql as $$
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

create function t5.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  execute 'set local role authenticated';
end $$;

create function t5.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
end $$;

-- Two CRs prove role-based, cross-creator deletion. The seed also has private
-- audit values so the public column projection can be checked independently.
insert into auth.users (id, email, encrypted_password) values
  ('cccccccc-0000-0000-0000-000000000051', '107125000@iceb.local', 'hash-cr-5'),
  ('cccccccc-0000-0000-0000-000000000052', '107125003@iceb.local', 'hash-other-cr-5'),
  ('aaaaaaaa-0000-0000-0000-000000000051', '107125001@iceb.local', 'hash-asha-5');
insert into public.profiles (id, roll_no, display_name, role) values
  ('cccccccc-0000-0000-0000-000000000051', '107125000', 'Class Rep', 'cr'),
  ('cccccccc-0000-0000-0000-000000000052', '107125003', 'Other Rep', 'cr'),
  ('aaaaaaaa-0000-0000-0000-000000000051', '107125001', 'Asha', 'student');

insert into public.class_cancellations (date, course, note, created_by)
values ('2026-12-04', 'Physics', 'Seed cancellation',
  'cccccccc-0000-0000-0000-000000000051');

select t5.eq('cancellation gets an id and creation timestamp',
  (select count(*)::text from public.class_cancellations
   where id is not null and created_at is not null), '1');
select t5.eq('private audit fixture records its creator',
  (select created_by::text from public.class_cancellations where course = 'Physics'),
  'cccccccc-0000-0000-0000-000000000051');

-- ================================================================ anonymous schedule access
select t5.as_anon();
select t5.eq('anonymous can read the complete public cancellation projection',
  (select count(*)::text from (
     select id, date, course, note from public.class_cancellations
   ) as schedule), '1');
select t5.eq('anonymous reads the public schedule values',
  (select count(*)::text from public.class_cancellations
   where date = '2026-12-04' and course = 'Physics'
     and note = 'Seed cancellation' and id is not null), '1');
select t5.blocked('anonymous wildcard read cannot expose audit columns',
  $$select * from public.class_cancellations$$, '42501');
select t5.blocked('anonymous cannot read created_by',
  $$select created_by from public.class_cancellations$$, '42501');
select t5.blocked('anonymous cannot read created_at',
  $$select created_at from public.class_cancellations$$, '42501');
select t5.blocked('anonymous cannot directly insert a cancellation',
  $$insert into public.class_cancellations(date, course)
    values ('2026-12-07', 'Denied')$$, '42501');
select t5.blocked('anonymous cannot directly update a cancellation',
  $$update public.class_cancellations set note = 'hacked' where course = 'Physics'$$, '42501');
select t5.blocked('anonymous cannot directly delete a cancellation',
  $$delete from public.class_cancellations where course = 'Physics'$$, '42501');
select t5.blocked('anonymous has no execute grant on the declaration RPC',
  $$select public.declare_class_cancellation('2026-12-07', 'Denied', null)$$, '42501');
select t5.blocked('anonymous has no execute grant on the deletion RPC',
  $$select public.delete_class_cancellation(
    (select id from public.class_cancellations where course = 'Physics')
  )$$, '42501');

-- ================================================================ student schedule access and write denial
reset role;
select t5.as_user('aaaaaaaa-0000-0000-0000-000000000051');
select t5.eq('student can read the public cancellation projection',
  (select count(*)::text from (
     select id, date, course, note from public.class_cancellations
   ) as schedule), '1');
select t5.blocked('student wildcard read cannot expose audit columns',
  $$select * from public.class_cancellations$$, '42501');
select t5.blocked('student cannot read created_by',
  $$select created_by from public.class_cancellations$$, '42501');
select t5.blocked('student cannot read created_at',
  $$select created_at from public.class_cancellations$$, '42501');
select t5.blocked('student cannot directly insert a cancellation',
  $$insert into public.class_cancellations(date, course)
    values ('2026-12-07', 'Denied')$$, '42501');
select t5.blocked('student cannot directly update a cancellation',
  $$update public.class_cancellations set note = 'hacked' where course = 'Physics'$$, '42501');
select t5.blocked('student cannot directly delete a cancellation',
  $$delete from public.class_cancellations where course = 'Physics'$$, '42501');
select t5.blocked('student RPC authorization fails before data validation',
  $$select public.declare_class_cancellation(null::date, E'Bad\nCourse', repeat('n', 201))$$, '42501');
select t5.blocked('student cannot delete through the RPC',
  $$select public.delete_class_cancellation(
    (select id from public.class_cancellations where course = 'Physics')
  )$$, '42501');

reset role;
select t5.eq('all anonymous and student write attempts left the schedule intact',
  (select count(*)::text || ':' || min(note) from public.class_cancellations),
  '1:Seed cancellation');

-- ================================================================ CR direct DML stays denied
select t5.as_user('cccccccc-0000-0000-0000-000000000051');
select t5.blocked('CR cannot bypass the declaration RPC with direct INSERT',
  $$insert into public.class_cancellations(date, course)
    values ('2026-12-07', 'Direct CR write')$$, '42501');
select t5.blocked('CR cannot bypass the RPC with direct UPDATE',
  $$update public.class_cancellations set note = 'hacked' where course = 'Physics'$$, '42501');
select t5.blocked('CR cannot bypass the deletion RPC with direct DELETE',
  $$delete from public.class_cancellations where course = 'Physics'$$, '42501');
select t5.blocked('CR also receives schedule columns only',
  $$select created_by from public.class_cancellations$$, '42501');

-- ================================================================ CR normalization and holiday declarations
select t5.eq('CR can declare a holiday with a NULL course',
  (public.declare_class_cancellation(
    '2026-12-05', null, '  Campus closed  '
  ) is not null)::text, 'true');
select t5.eq('CR can declare a holiday with a blank course and blank note',
  (public.declare_class_cancellation('2026-12-06', '    ', '   ') is not null)::text,
  'true');
select t5.eq('CR can declare one exact course cancellation',
  (public.declare_class_cancellation(
    '2026-12-07', '  Quantum Mechanics  ', '  Instructor absent  '
  ) is not null)::text, 'true');
select t5.eq('an explicit holiday wildcard is also accepted',
  (public.declare_class_cancellation('2026-12-08', ' * ', null) is not null)::text,
  'true');

reset role;
select t5.eq('NULL course normalizes to a holiday and note is trimmed',
  (select course || ':' || note from public.class_cancellations where date = '2026-12-05'),
  '*:Campus closed');
select t5.eq('blank course normalizes to a holiday and blank note becomes NULL',
  (select course || ':' || coalesce(note, '<null>')
   from public.class_cancellations where date = '2026-12-06'), '*:<null>');
select t5.eq('ordinary course and note are stored with exact trimmed values',
  (select course || ':' || note || ':' || created_by::text
   from public.class_cancellations where date = '2026-12-07'),
  'Quantum Mechanics:Instructor absent:cccccccc-0000-0000-0000-000000000051');
select t5.eq('explicit wildcard is trimmed and preserved',
  (select course from public.class_cancellations where date = '2026-12-08'), '*');

select t5.as_anon();
select t5.eq('new CR declarations immediately appear in anonymous schedule reads',
  (select count(*)::text from public.class_cancellations), '5');
select t5.eq('public readers receive all three whole-day holidays',
  (select count(*)::text from public.class_cancellations where course = '*'), '3');

-- ================================================================ RPC validation and uniqueness
reset role;
select t5.as_user('cccccccc-0000-0000-0000-000000000051');
select t5.blocked('declaration RPC requires a date',
  $$select public.declare_class_cancellation(null::date, 'Valid', null)$$, '22023');
select t5.blocked('declaration RPC rejects a course longer than 80 trimmed characters',
  $$select public.declare_class_cancellation('2026-12-09', repeat('x', 81), null)$$, '22023');
select t5.blocked('declaration RPC rejects a line feed in a course',
  $$select public.declare_class_cancellation('2026-12-09', E'Invalid\nCourse', null)$$, '22023');
select t5.blocked('declaration RPC rejects a carriage return in a course',
  $$select public.declare_class_cancellation('2026-12-09', E'Invalid\rCourse', null)$$, '22023');
select t5.blocked('declaration RPC rejects a note longer than 200 trimmed characters',
  $$select public.declare_class_cancellation('2026-12-09', 'Valid', repeat('n', 201))$$, '22023');
select t5.blocked('normalized date and ordinary course are unique',
  $$select public.declare_class_cancellation(
    '2026-12-07', '  Quantum Mechanics  ', 'duplicate'
  )$$, '23505');
select t5.blocked('normalized blank holiday course is unique per date',
  $$select public.declare_class_cancellation('2026-12-05', '   ', 'duplicate')$$, '23505');
reset role;
select t5.eq('all rejected declarations were atomic',
  (select count(*)::text from public.class_cancellations), '5');
select t5.eq('rejected declarations left no rows on their shared validation date',
  (select count(*)::text from public.class_cancellations where date = '2026-12-09'), '0');

-- ================================================================ deletion restores schedules and is idempotent
select t5.as_user('cccccccc-0000-0000-0000-000000000052');
do $$
declare target_id uuid;
begin
  select id into target_id from public.class_cancellations
    where course = 'Quantum Mechanics';
  perform public.delete_class_cancellation(target_id);
  perform public.delete_class_cancellation(target_id);
  perform public.delete_class_cancellation(null::uuid);
  perform public.delete_class_cancellation('dddddddd-0000-0000-0000-000000000055');
end $$;
reset role;
select t5.eq('another CR can remove a declaration created by the first CR',
  (select count(*)::text from public.class_cancellations
   where course = 'Quantum Mechanics'), '0');
select t5.eq('repeated, NULL, and missing-ID deletes leave other declarations untouched',
  (select count(*)::text from public.class_cancellations), '4');

select t5.as_anon();
select t5.eq('deletion restores the course in public schedule reads',
  (select count(*)::text from public.class_cancellations
   where date = '2026-12-07' and course = 'Quantum Mechanics'), '0');
select t5.eq('deletion leaves the related whole-day holidays public',
  (select count(*)::text from public.class_cancellations where course = '*'), '3');

-- ================================================================ earlier CR RPCs remain operational
reset role;
select t5.as_user('cccccccc-0000-0000-0000-000000000052');
select t5.eq('extra-class creation still works after the cancellation migration',
  (public.add_extra_class(
    '2026-12-04', 'Regression Lab', '10:00', '11:00', null, false
  ) is not null)::text, 'true');
select t5.eq('official attendance save still works after the cancellation migration',
  public.set_session_attendance(
    '2026-12-04|08:30|Physics',
    array['aaaaaaaa-0000-0000-0000-000000000051']::uuid[]
  )::text, '3');
select t5.eq('official roster RPC still returns the complete roster',
  (select count(*)::text
   from public.get_session_attendance('2026-12-04|08:30|Physics')), '3');

-- ================================================================ audit FK retention
reset role;
delete from auth.users where id = 'cccccccc-0000-0000-0000-000000000051';
select t5.eq('deleting the creator retains every cancellation and clears private audit FKs',
  (select count(*)::text from public.class_cancellations where created_by is null), '4');
select t5.eq('creator deletion does not remove public schedule declarations',
  (select count(*)::text from public.class_cancellations), '4');
select t5.eq('unauthorized deletion targets still retain their original schedule data',
  (select count(*)::text from public.class_cancellations
   where course = 'Physics' and note = 'Seed cancellation'), '1');
select t5.eq('creator account cleanup retains other users'' official attendance',
  (select count(*)::text from public.attendance_marks
   where session_id = '2026-12-04|08:30|Physics' and is_official), '2');

select pg_catalog.set_config('request.jwt.claim.sub', '', true);
do $$ begin raise notice 'ALL CLASS CANCELLATION TESTS PASSED'; end $$;
rollback;
