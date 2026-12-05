-- Tests for 0009_personally_pinned_clubs.sql. Every fixture and role switch is
-- contained in one transaction and rolled back; no live database is touched.
begin;

create schema t9;
grant usage on schema t9 to anon, authenticated, service_role;

create function t9.eq(label text, got text, want text) returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'FAIL %: got [%] expected [%]', label, got, want;
  end if;
  raise notice 'PASS  %', label;
end $$;

create function t9.eq_json(label text, got jsonb, want jsonb)
returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'FAIL %: got [%] expected [%]', label, got, want;
  end if;
  raise notice 'PASS  %', label;
end $$;

create function t9.blocked(label text, stmt text, want_state text default null)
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

create function t9.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  execute 'set local role authenticated';
end $$;

create function t9.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
end $$;

insert into auth.users (id, email, encrypted_password) values
  ('00000000-0000-0000-0000-000000000901', '107125300@iceb.local', 'hash-a-9'),
  ('00000000-0000-0000-0000-000000000902', '107125301@iceb.local', 'hash-b-9'),
  ('00000000-0000-0000-0000-000000000903', '107125302@iceb.local', 'hash-cr-9'),
  ('00000000-0000-0000-0000-000000000904', '107125303@iceb.local', 'hash-cascade-9'),
  ('00000000-0000-0000-0000-000000000928', '107125028@iceb.local', 'hash-inactive-9'),
  ('00000000-0000-0000-0000-000000000999', '107125399@iceb.local', 'hash-no-profile-9');

insert into public.profiles (id, roll_no, role, is_active) values
  ('00000000-0000-0000-0000-000000000901', '107125300', 'student', true),
  ('00000000-0000-0000-0000-000000000902', '107125301', 'student', true),
  ('00000000-0000-0000-0000-000000000903', '107125302', 'cr', true),
  ('00000000-0000-0000-0000-000000000904', '107125303', 'student', true),
  ('00000000-0000-0000-0000-000000000928', '107125028', 'student', false);

-- Existing data must not let a discontinued account bypass either RPC's active
-- profile check. There are deliberately no audit/owner columns beyond user_id.
insert into public.club_pins (user_id, club_id)
values ('00000000-0000-0000-0000-000000000928', 'inactive-club');

-- ================================================================ schema and hardening
select t9.eq('club pins contain only owner club id and creation timestamp',
  (select string_agg(column_name, ',' order by ordinal_position)
   from information_schema.columns
   where table_schema = 'public' and table_name = 'club_pins'),
  'user_id,club_id,created_at');
select t9.eq('pin reader has no caller-selected user argument',
  pg_get_function_identity_arguments('public.get_my_club_pins()'::regprocedure), '');
select t9.eq('pin toggle accepts only a club id',
  pg_get_function_identity_arguments('public.toggle_club_pin(text)'::regprocedure),
  'p_club_id text');
select t9.eq('pin reader is stable security definer with exactly an empty search_path',
  (select (prosecdef and provolatile = 's'
           and proconfig = array['search_path=""']::text[])::text
   from pg_proc where oid = 'public.get_my_club_pins()'::regprocedure), 'true');
select t9.eq('pin toggle is volatile security definer with exactly an empty search_path',
  (select (prosecdef and provolatile = 'v'
           and proconfig = array['search_path=""']::text[])::text
   from pg_proc where oid = 'public.toggle_club_pin(text)'::regprocedure), 'true');
select t9.eq('only authenticated can execute the pin reader',
  (has_function_privilege('authenticated', 'public.get_my_club_pins()', 'EXECUTE')
   and not has_function_privilege('anon', 'public.get_my_club_pins()', 'EXECUTE')
   and not has_function_privilege('service_role', 'public.get_my_club_pins()', 'EXECUTE'))::text,
  'true');
select t9.eq('only authenticated can execute the pin toggle',
  (has_function_privilege('authenticated', 'public.toggle_club_pin(text)', 'EXECUTE')
   and not has_function_privilege('anon', 'public.toggle_club_pin(text)', 'EXECUTE')
   and not has_function_privilege('service_role', 'public.toggle_club_pin(text)', 'EXECUTE'))::text,
  'true');
select t9.eq('authenticated has SELECT but no direct table DML privileges',
  (has_table_privilege('authenticated', 'public.club_pins', 'SELECT')
   and not has_table_privilege('authenticated', 'public.club_pins', 'INSERT')
   and not has_table_privilege('authenticated', 'public.club_pins', 'UPDATE')
   and not has_table_privilege('authenticated', 'public.club_pins', 'DELETE'))::text,
  'true');
select t9.eq('anonymous has no club pin table privilege',
  (not has_table_privilege('anon', 'public.club_pins', 'SELECT')
   and not has_table_privilege('anon', 'public.club_pins', 'INSERT')
   and not has_table_privilege('anon', 'public.club_pins', 'UPDATE')
   and not has_table_privilege('anon', 'public.club_pins', 'DELETE'))::text,
  'true');

select t9.blocked('raw club id must already be trimmed',
  $$insert into public.club_pins(user_id, club_id)
    values ('00000000-0000-0000-0000-000000000901', ' untrimmed ')$$, '23514');
select t9.blocked('raw club id cannot be empty',
  $$insert into public.club_pins(user_id, club_id)
    values ('00000000-0000-0000-0000-000000000901', '')$$, '23514');
select t9.blocked('raw club id cannot exceed eighty characters',
  $$insert into public.club_pins(user_id, club_id)
    values ('00000000-0000-0000-0000-000000000901', repeat('x', 81))$$, '23514');
select t9.blocked('raw club id cannot contain a newline',
  $$insert into public.club_pins(user_id, club_id)
    values ('00000000-0000-0000-0000-000000000901', E'line\nbreak')$$, '23514');
select t9.blocked('raw club id cannot contain a carriage return',
  $$insert into public.club_pins(user_id, club_id)
    values ('00000000-0000-0000-0000-000000000901', E'line\rbreak')$$, '23514');
select t9.blocked('raw club id cannot contain another control character',
  $$insert into public.club_pins(user_id, club_id)
    values ('00000000-0000-0000-0000-000000000901', E'tab\tbreak')$$, '23514');

-- ================================================================ authentication and anonymous access
select t9.as_anon();
select t9.blocked('anonymous cannot SELECT club pins',
  $$select * from public.club_pins$$, '42501');
select t9.blocked('anonymous cannot directly insert a club pin',
  $$insert into public.club_pins(user_id, club_id)
    values ('00000000-0000-0000-0000-000000000901', 'forged')$$, '42501');
select t9.blocked('anonymous cannot read personal pins through the RPC',
  $$select public.get_my_club_pins()$$, '42501');
select t9.blocked('anonymous cannot toggle a pin',
  $$select public.toggle_club_pin('robotics')$$, '42501');

reset role;
select t9.as_user('00000000-0000-0000-0000-000000000999');
select t9.blocked('signed-in auth user without a profile cannot read pins',
  $$select public.get_my_club_pins()$$, '42501');
select t9.blocked('signed-in auth user without a profile cannot toggle pins',
  $$select public.toggle_club_pin('robotics')$$, '42501');
select t9.blocked('profile authorization precedes club id validation',
  $$select public.toggle_club_pin('')$$, '42501');

reset role;
select t9.as_user('00000000-0000-0000-0000-000000000928');
select t9.blocked('inactive roll 107125028 cannot read existing pins through the RPC',
  $$select public.get_my_club_pins()$$, '42501');
select t9.blocked('inactive roll 107125028 cannot toggle pins',
  $$select public.toggle_club_pin('robotics')$$, '42501');
select t9.blocked('inactive account authorization precedes club id validation',
  $$select public.toggle_club_pin(E'bad\nclub')$$, '42501');

-- ================================================================ repeated toggles and own-id validation
reset role;
select t9.as_user('00000000-0000-0000-0000-000000000901');
select t9.eq_json('active student initially has an empty JSON array',
  public.get_my_club_pins(), '[]'::jsonb);
select t9.eq_json('first toggle trims surrounding spaces and pins a club',
  public.toggle_club_pin('  robotics  '),
  '{"club_id":"robotics","pinned":true}'::jsonb);
select t9.eq_json('repeated toggle of the canonical id unpins it',
  public.toggle_club_pin('robotics'),
  '{"club_id":"robotics","pinned":false}'::jsonb);
select t9.eq_json('unpinning the only club returns to an empty JSON array',
  public.get_my_club_pins(), '[]'::jsonb);
select t9.eq_json('a third toggle pins the same account and club again',
  public.toggle_club_pin(' robotics '),
  '{"club_id":"robotics","pinned":true}'::jsonb);
select t9.eq('one account and club have exactly one persisted row',
  (select count(*)::text from public.club_pins
   where user_id = auth.uid() and club_id = 'robotics'), '1');
select t9.eq_json('a second own club can be pinned',
  public.toggle_club_pin('coding'),
  '{"club_id":"coding","pinned":true}'::jsonb);
select t9.eq_json('additional own club ids are trimmed independently',
  public.toggle_club_pin(' photography '),
  '{"club_id":"photography","pinned":true}'::jsonb);
select t9.eq_json('own pin list contains exactly club_id objects and no person data',
  public.get_my_club_pins(),
  '[{"club_id":"coding"},{"club_id":"photography"},{"club_id":"robotics"}]'::jsonb);
select t9.eq('own direct SELECT sees all and only the three own rows',
  (select count(*)::text || ':' || bool_and(user_id = auth.uid())::text ||
          ':' || bool_and(created_at is not null)::text
   from public.club_pins), '3:true:true');

select t9.blocked('toggle rejects a NULL club id',
  $$select public.toggle_club_pin(null::text)$$, '22023');
select t9.blocked('toggle rejects an empty club id',
  $$select public.toggle_club_pin('')$$, '22023');
select t9.blocked('toggle rejects an all-space club id after trimming',
  $$select public.toggle_club_pin('    ')$$, '22023');
select t9.blocked('toggle rejects more than eighty characters after trimming',
  $$select public.toggle_club_pin('  ' || repeat('x', 81) || '  ')$$, '22023');
select t9.blocked('toggle rejects a newline',
  $$select public.toggle_club_pin(E'bad\nclub')$$, '22023');
select t9.blocked('toggle rejects a carriage return',
  $$select public.toggle_club_pin(E'bad\rclub')$$, '22023');
select t9.blocked('toggle rejects a tab control character',
  $$select public.toggle_club_pin(E'bad\tclub')$$, '22023');
select t9.blocked('toggle rejects a DEL control character',
  $$select public.toggle_club_pin('bad' || chr(127) || 'club')$$, '22023');
select t9.eq_json('exactly eighty characters survive surrounding-space trimming',
  public.toggle_club_pin('  ' || repeat('x', 80) || '  '),
  jsonb_build_object('club_id', repeat('x', 80), 'pinned', true));
select t9.eq_json('the canonical eighty-character id can be toggled back off',
  public.toggle_club_pin(repeat('x', 80)),
  jsonb_build_object('club_id', repeat('x', 80), 'pinned', false));
select t9.eq_json('all rejected and boundary toggles leave the prior own set unchanged',
  public.get_my_club_pins(),
  '[{"club_id":"coding"},{"club_id":"photography"},{"club_id":"robotics"}]'::jsonb);

-- Neither function has an arbitrary target-user overload; an injected uuid can
-- never select or mutate another person's favorites.
select t9.blocked('pin reader has no impersonation parameter',
  $$select public.get_my_club_pins(
    '00000000-0000-0000-0000-000000000902'::uuid)$$, '42883');
select t9.blocked('pin toggle has no impersonation parameter',
  $$select public.toggle_club_pin('robotics',
    '00000000-0000-0000-0000-000000000902'::uuid)$$, '42883');

-- Authenticated users, including for their own rows, have no direct DML path.
select t9.blocked('student cannot directly insert an own pin',
  $$insert into public.club_pins(user_id, club_id)
    values (auth.uid(), 'direct-own')$$, '42501');
select t9.blocked('student cannot directly forge another person pin',
  $$insert into public.club_pins(user_id, club_id)
    values ('00000000-0000-0000-0000-000000000902', 'forged')$$, '42501');
select t9.blocked('student cannot directly update an own pin',
  $$update public.club_pins set club_id = 'changed' where user_id = auth.uid()$$, '42501');
select t9.blocked('student cannot directly delete an own pin',
  $$delete from public.club_pins where user_id = auth.uid()$$, '42501');

-- ================================================================ isolation, CRs, and cross-device reads
reset role;
select t9.as_user('00000000-0000-0000-0000-000000000902');
select t9.eq_json('another student cannot see the first student personal list',
  public.get_my_club_pins(), '[]'::jsonb);
select t9.eq_json('the same club can be pinned independently by another account',
  public.toggle_club_pin('robotics'),
  '{"club_id":"robotics","pinned":true}'::jsonb);
select t9.eq_json('second-device-style session adds a different own club',
  public.toggle_club_pin('second-device'),
  '{"club_id":"second-device","pinned":true}'::jsonb);
select t9.eq_json('second student receives only that student own club ids',
  public.get_my_club_pins(),
  '[{"club_id":"robotics"},{"club_id":"second-device"}]'::jsonb);
select t9.eq('RLS hides another user even when the query explicitly targets that user',
  (select count(*)::text from public.club_pins
   where user_id = '00000000-0000-0000-0000-000000000901'), '0');
select t9.eq('unqualified direct SELECT exposes only the caller own rows',
  (select count(*)::text || ':' || bool_and(user_id = auth.uid())::text
   from public.club_pins), '2:true');

reset role;
select t9.as_user('00000000-0000-0000-0000-000000000903');
select t9.eq('CR direct SELECT cannot inspect any student favorites',
  (select count(*)::text from public.club_pins), '0');
select t9.eq_json('CR personal RPC does not become an admin or rank list',
  public.get_my_club_pins(), '[]'::jsonb);
select t9.eq_json('active CR can maintain only the CR personal pin set',
  public.toggle_club_pin('cr-only'),
  '{"club_id":"cr-only","pinned":true}'::jsonb);
select t9.eq('CR direct SELECT now includes only the one CR-owned pin',
  (select count(*)::text || ':' || min(club_id) || ':' ||
          count(*) filter (where user_id <> auth.uid())::text
   from public.club_pins), '1:cr-only:0');

reset role;
select t9.as_user('00000000-0000-0000-0000-000000000901');
select t9.eq_json('a later session for the first account recovers its complete own set',
  public.get_my_club_pins(),
  '[{"club_id":"coding"},{"club_id":"photography"},{"club_id":"robotics"}]'::jsonb);

reset role;
select t9.eq('same club slug remains one independent row per account',
  (select count(*)::text from public.club_pins where club_id = 'robotics'), '2');
select t9.blocked('composite primary key prevents duplicate raw account club rows',
  $$insert into public.club_pins(user_id, club_id)
    values ('00000000-0000-0000-0000-000000000901', 'robotics')$$, '23505');

-- ================================================================ deletion cascade and cleanup
select t9.as_user('00000000-0000-0000-0000-000000000904');
select public.toggle_club_pin('first-device');
select public.toggle_club_pin('second-device');
select t9.eq_json('cascade fixture persists two personal pins',
  public.get_my_club_pins(),
  '[{"club_id":"first-device"},{"club_id":"second-device"}]'::jsonb);

reset role;
select t9.eq('all current fixtures are present before account deletion',
  (select count(*)::text from public.club_pins), '9');
delete from auth.users
where id = '00000000-0000-0000-0000-000000000904';
select t9.eq('deleting an auth user cascades its profile and every personal pin',
  (select (not exists (select 1 from auth.users
                        where id = '00000000-0000-0000-0000-000000000904')
           and not exists (select 1 from public.profiles
                           where id = '00000000-0000-0000-0000-000000000904')
           and not exists (select 1 from public.club_pins
                           where user_id = '00000000-0000-0000-0000-000000000904'))::text),
  'true');
select t9.eq('account deletion leaves every other account pin untouched',
  (select count(*)::text from public.club_pins), '7');

reset role;
select t9.as_user('00000000-0000-0000-0000-000000000901');
select t9.eq_json('survivor still reads only the same three private pins after cleanup',
  public.get_my_club_pins(),
  '[{"club_id":"coding"},{"club_id":"photography"},{"club_id":"robotics"}]'::jsonb);

-- ================================================================ rerunnable Supabase SQL Editor migration
-- Reproduce the case where public.club_pins already exists and contains a
-- student's pins. The schema repair is inside this rollback-only test transaction.
reset role;
select t9.eq('fixtures remain before rerunning migration 0009',
  (select count(*)::text from public.club_pins), '7');
\ir ../migrations/0009_personally_pinned_clubs.sql
select t9.eq('rerunning migration 0009 preserves every existing pin row',
  (select count(*)::text from public.club_pins), '7');
select t9.as_user('00000000-0000-0000-0000-000000000901');
select t9.eq_json('rerunning migration 0009 preserves the exact private pin set',
  public.get_my_club_pins(),
  '[{"club_id":"coding"},{"club_id":"photography"},{"club_id":"robotics"}]'::jsonb);
select t9.eq_json('pin toggle still works after an idempotent schema reapply',
  public.toggle_club_pin('rerun-check'),
  '{"club_id":"rerun-check","pinned":true}'::jsonb);
select t9.eq_json('post-rerun toggle preserves the old set while adding only the new own pin',
  public.get_my_club_pins(),
  '[{"club_id":"coding"},{"club_id":"photography"},{"club_id":"rerun-check"},{"club_id":"robotics"}]'::jsonb);

reset role;
select pg_catalog.set_config('request.jwt.claim.sub', '', true);
do $$ begin raise notice 'ALL PERSONAL CLUB PIN TESTS PASSED'; end $$;
rollback;
