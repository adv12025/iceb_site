-- Tests for 0014_password_reset_codes.sql. Fixtures roll back.

begin;

create schema t14;
grant usage on schema t14 to anon, authenticated, service_role;

create function t14.eq(label text, got text, want text) returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'FAIL %: got [%] expected [%]', label, got, want;
  end if;
  raise notice 'PASS  %', label;
end $$;

create function t14.blocked(label text, stmt text, want_state text default null) returns void language plpgsql as $$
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

create function t14.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
end $$;

create function t14.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  execute 'set local role authenticated';
end $$;

create function t14.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role service_role';
end $$;

insert into auth.users (id, email, encrypted_password) values
  ('aaaaaaaa-0000-0000-0000-000000001401', '107130100@iceb.local', 'hash-14');

insert into public.profiles (id, roll_no, role, is_active) values
  ('aaaaaaaa-0000-0000-0000-000000001401', '107130100', 'student', true);

select t14.as_anon();
select t14.blocked('anonymous cannot read reset codes',
  $$select * from public.password_reset_codes$$, '42501');
select t14.blocked('anonymous cannot insert reset codes',
  $$insert into public.password_reset_codes (user_id, code_hash, expires_at)
    values ('aaaaaaaa-0000-0000-0000-000000001401', repeat('a', 64), now() + interval '15 minutes')$$, '42501');

select t14.as_user('aaaaaaaa-0000-0000-0000-000000001401');
select t14.blocked('an authenticated student cannot read reset codes',
  $$select * from public.password_reset_codes$$, '42501');
select t14.blocked('an authenticated student cannot update reset codes',
  $$update public.password_reset_codes set attempts = 5$$, '42501');
select t14.blocked('an authenticated student cannot delete reset codes',
  $$delete from public.password_reset_codes$$, '42501');

select t14.as_service();
insert into public.password_reset_codes (user_id, code_hash, expires_at)
values ('aaaaaaaa-0000-0000-0000-000000001401', repeat('b', 64), now() + interval '15 minutes');
select t14.eq('the service role can create a reset code',
  (select count(*)::text from public.password_reset_codes), '1');
select t14.blocked('a code hash must be exactly 64 characters',
  $$insert into public.password_reset_codes (user_id, code_hash, expires_at)
    values ('aaaaaaaa-0000-0000-0000-000000001401', 'short', now() + interval '15 minutes')$$, '23514');
select t14.blocked('attempts cannot be negative',
  $$update public.password_reset_codes set attempts = -1$$, '23514');
select t14.eq('the reset table has RLS enabled',
  (select relrowsecurity::text from pg_class
   where oid = 'public.password_reset_codes'::regclass), 'true');
select t14.eq('only the service role has table privileges',
  (select (has_table_privilege('anon', 'public.password_reset_codes', 'select')
           or has_table_privilege('authenticated', 'public.password_reset_codes', 'select')
           or not has_table_privilege('service_role', 'public.password_reset_codes', 'select'))::text), 'false');

reset role;
delete from auth.users where id = 'aaaaaaaa-0000-0000-0000-000000001401';
select t14.eq('deleting the account cascades its reset codes',
  (select count(*)::text from public.password_reset_codes), '0');

rollback;
