-- Tests for 0013_account_access_controls.sql. Fixtures roll back.

begin;

create schema t13;
grant usage on schema t13 to anon, authenticated, service_role;

create function t13.eq(label text, got text, want text) returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'FAIL %: got [%] expected [%]', label, got, want;
  end if;
  raise notice 'PASS  %', label;
end $$;

create function t13.blocked(label text, stmt text, want_state text default null) returns void language plpgsql as $$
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

create function t13.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  execute 'set local role authenticated';
end $$;

create function t13.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
end $$;

insert into auth.users (id, email, encrypted_password) values
  ('cccccccc-0000-0000-0000-000000001301', '107129100@iceb.local', 'hash-cr-a-13'),
  ('dddddddd-0000-0000-0000-000000001302', '107129101@iceb.local', 'hash-cr-b-13'),
  ('aaaaaaaa-0000-0000-0000-000000001303', '107129102@iceb.local', 'hash-student-13'),
  ('bbbbbbbb-0000-0000-0000-000000001304', '107129103@iceb.local', 'hash-inactive-13'),
  ('ffffffff-0000-0000-0000-000000001305', '107129104@iceb.local', 'hash-no-profile-13');

insert into public.profiles (id, roll_no, role, is_active, must_change_password) values
  ('cccccccc-0000-0000-0000-000000001301', '107129100', 'cr', true, false),
  ('dddddddd-0000-0000-0000-000000001302', '107129101', 'cr', true, false),
  ('aaaaaaaa-0000-0000-0000-000000001303', '107129102', 'student', true, true),
  ('bbbbbbbb-0000-0000-0000-000000001304', '107129103', 'student', false, false);

-- ================================================================ authorization
select t13.as_anon();
select t13.blocked('anonymous cannot list accounts',
  $$select public.list_students()$$, '42501');
select t13.blocked('anonymous cannot change a role',
  $$select public.set_student_role('107129102', 'cr')$$, '42501');
select t13.blocked('anonymous cannot disable an account',
  $$select public.set_student_active('107129102', false)$$, '42501');

select t13.as_user('aaaaaaaa-0000-0000-0000-000000001303');
select t13.blocked('a student cannot list accounts',
  $$select public.list_students()$$, '42501');
select t13.blocked('a student cannot promote anyone',
  $$select public.set_student_role('107129102', 'cr')$$, '42501');
select t13.blocked('a student cannot disable anyone',
  $$select public.set_student_active('107129103', true)$$, '42501');
select t13.blocked('a student cannot change the password flag',
  $$select public.set_student_must_change('107129102', false)$$, '42501');

-- ================================================================ listing
select t13.as_user('cccccccc-0000-0000-0000-000000001301');
create temporary table t13_list as select public.list_students() as doc;
select t13.eq('CR sees every account including disabled ones and no private fields',
  (select count(*)::text from t13_list, lateral jsonb_array_elements(doc) item), '4');
select t13.eq('list returns roll number, name, role, active and password flag only',
  (select bool_and(keys.key in ('rollNo', 'name', 'role', 'isActive', 'mustChangePassword'))::text
   from t13_list, lateral jsonb_array_elements(doc) item,
        lateral jsonb_object_keys(item) keys(key)), 'true');
select t13.eq('inactive and active flags are preserved in the list',
  (select (item ->> 'isActive') || ':' || (item ->> 'role')
   from t13_list, lateral jsonb_array_elements(doc) item
   where item ->> 'rollNo' = '107129103'), 'false:student');

-- ================================================================ role changes
select public.set_student_role('107129102', 'cr');
select t13.eq('a CR can promote a student to class rep',
  (select item ->> 'role' from jsonb_array_elements(public.list_students()) item where item ->> 'rollNo' = '107129102'), 'cr');
select public.set_student_role('107129102', 'student');
select t13.eq('a CR can demote another class rep back to student',
  (select item ->> 'role' from jsonb_array_elements(public.list_students()) item where item ->> 'rollNo' = '107129102'), 'student');
select t13.blocked('a CR cannot change their own role',
  $$select public.set_student_role('107129100', 'student')$$, '42501');
select t13.blocked('an invalid role is refused',
  $$select public.set_student_role('107129102', 'admin')$$, '22023');
select t13.blocked('an unknown roll number is refused',
  $$select public.set_student_role('NOBODY999', 'cr')$$, '22023');

-- ================================================================ access changes
select public.set_student_active('107129102', false);
select t13.eq('a CR can disable another account',
  (select item ->> 'isActive' from jsonb_array_elements(public.list_students()) item where item ->> 'rollNo' = '107129102'), 'false');
select public.set_student_active('107129102', true);
select t13.eq('a CR can re-enable another account',
  (select item ->> 'isActive' from jsonb_array_elements(public.list_students()) item where item ->> 'rollNo' = '107129102'), 'true');
select t13.blocked('a CR cannot disable their own account',
  $$select public.set_student_active('107129100', false)$$, '42501');
select t13.blocked('an unknown account cannot be disabled',
  $$select public.set_student_active('NOBODY999', false)$$, '22023');

-- ================================================================ password flag
select public.set_student_must_change('107129102', false);
select t13.eq('a CR can clear the forced-change flag for another account',
  (select item ->> 'mustChangePassword' from jsonb_array_elements(public.list_students()) item where item ->> 'rollNo' = '107129102'), 'false');
select public.set_student_must_change('107129102', true);
select t13.eq('a CR can force a password change again',
  (select item ->> 'mustChangePassword' from jsonb_array_elements(public.list_students()) item where item ->> 'rollNo' = '107129102'), 'true');

-- ================================================================ hardening
select t13.blocked('a CR cannot bypass the RPCs with a direct profile update',
  $$update public.profiles set role = 'student' where roll_no = '107129102'$$, '42501');
select t13.eq('the account RPCs are security definer with an empty search_path',
  (select count(*)::text from pg_proc
   where proname in ('list_students', 'set_student_role', 'set_student_active', 'set_student_must_change')
     and prosecdef and proconfig = array['search_path=""']::text[]), '4');

select t13.as_user('ffffffff-0000-0000-0000-000000001305');
select t13.blocked('an auth user without a profile cannot list accounts',
  $$select public.list_students()$$, '42501');

rollback;
