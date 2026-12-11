-- Tests for 0012_content_publishing.sql. Fixtures roll back at the end.

begin;

create schema t12;
grant usage on schema t12 to anon, authenticated, service_role;

create function t12.eq(label text, got text, want text) returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'FAIL %: got [%] expected [%]', label, got, want;
  end if;
  raise notice 'PASS  %', label;
end $$;

create function t12.blocked(label text, stmt text, want_state text default null) returns void language plpgsql as $$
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

create function t12.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  execute 'set local role authenticated';
end $$;

create function t12.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
end $$;

create function t12.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role service_role';
end $$;

-- ================================================================ fixtures
insert into auth.users (id, email, encrypted_password) values
  ('cccccccc-0000-0000-0000-000000001201', '107128100@iceb.local', 'hash-cr-12'),
  ('aaaaaaaa-0000-0000-0000-000000001202', '107128101@iceb.local', 'hash-student-12'),
  ('11111111-0000-0000-0000-000000001203', '107128102@iceb.local', 'hash-inactive-12'),
  ('ffffffff-0000-0000-0000-000000001204', '107128103@iceb.local', 'hash-no-profile-12');

insert into public.profiles (id, roll_no, role, is_active) values
  ('cccccccc-0000-0000-0000-000000001201', '107128100', 'cr', true),
  ('aaaaaaaa-0000-0000-0000-000000001202', '107128101', 'student', true),
  ('11111111-0000-0000-0000-000000001203', '107128102', 'cr', false);

-- ================================================================ public read and privileges
select t12.as_anon();
select t12.eq('anonymous can read an empty public content payload',
  (select (jsonb_array_length(doc -> 'announcements')::text || ':' ||
           jsonb_array_length(doc -> 'notes')::text || ':' ||
           jsonb_array_length(doc -> 'links')::text || ':' ||
           jsonb_array_length(doc -> 'archives')::text || ':' ||
           coalesce(doc ->> 'timetable', '<null>') || ':' ||
           coalesce(doc ->> 'initialized', '<null>'))
   from (select public.get_public_content() as doc) q), '0:0:0:0:<null>:false');
select t12.blocked('anonymous cannot add content',
  $$select public.add_content_item('note', '{}'::jsonb)$$, '42501');
select t12.blocked('anonymous cannot delete content',
  $$select public.delete_content_item('note', 'abcdefghijk')$$, '42501');
select t12.blocked('anonymous cannot change the timetable',
  $$select public.set_weekly_timetable('{}'::jsonb)$$, '42501');

select t12.as_user('aaaaaaaa-0000-0000-0000-000000001202');
select t12.blocked('a student cannot add content',
  $$select public.add_content_item('announcement', '{}'::jsonb)$$, '42501');
select t12.blocked('a student cannot clear the timetable',
  $$select public.clear_weekly_timetable()$$, '42501');

select t12.as_user('11111111-0000-0000-0000-000000001203');
select t12.blocked('an inactive CR cannot add content',
  $$select public.add_content_item('link', '{}'::jsonb)$$, '42501');

select t12.as_user('cccccccc-0000-0000-0000-000000001201');

-- ================================================================ notes
select t12.blocked('a note needs a cycle and unit for slides',
  $$select public.add_content_item('note', '{"semester":"Semester 1","subject":"Physics","title":"Unit 1","type":"slides","url":"https://example.com/a.pdf"}'::jsonb)$$, '22023');
select t12.blocked('a javascript URL is refused',
  $$select public.add_content_item('note', '{"semester":"Semester 1","subject":"Physics","title":"Bad","type":"pyq","url":"javascript:alert(1)"}'::jsonb)$$, '22023');
select t12.blocked('a note missing a URL is refused',
  $$select public.add_content_item('note', '{"semester":"Semester 1","subject":"Physics","title":"Bad","type":"pyq"}'::jsonb)$$, '22023');

select public.add_content_item('note', '{"semester":"Semester 1","subject":"Physics","title":"Unit 1 – Vectors","type":"slides","url":"https://example.com/vectors.pdf","cycle":"CT1","unit":"Unit 1","code":"PHIR12"}'::jsonb);
select public.add_content_item('note', '{"semester":"Semester 1","subject":"Physics","title":"Old paper","type":"pyq","url":"files/old.pdf"}'::jsonb);
select t12.eq('CR can add a normal note and a legacy files/ URL note',
  (select jsonb_array_length(public.get_public_content() -> 'notes')::text), '2');
select t12.eq('stored note keeps its public fields',
  (select (item ->> 'title') || ':' || (item ->> 'cycle') || ':' || (item ->> 'unit')
   from jsonb_array_elements(public.get_public_content() -> 'notes') item
   where item ->> 'title' = 'Unit 1 – Vectors'),
  'Unit 1 – Vectors:CT1:Unit 1');

-- ================================================================ announcements
select t12.blocked('an announcement needs an ISO date',
  $$select public.add_content_item('announcement', '{"title":"Bad","body":"x","date":"12-12-2026","tag":"academic"}'::jsonb)$$, '22023');
select t12.blocked('an announcement link cannot be a data URL',
  $$select public.add_content_item('announcement', '{"title":"Bad","body":"x","date":"2026-12-12","tag":"academic","link":"data:text/html,x"}'::jsonb)$$, '22023');

select public.add_content_item('announcement', '{"title":"Older notice","body":"Body","date":"2026-12-01","tag":"academic","pinned":false,"link":"https://example.com/notice","linkLabel":"Notice"}'::jsonb);
select public.add_content_item('announcement', '{"title":"Pinned notice","body":"Body","date":"2026-12-02","tag":"clubs","pinned":true,"clubId":"enrich"}'::jsonb);
select t12.eq('CR can add announcements and pinned ones come first',
  (select string_agg(item ->> 'title', ',')
   from (select jsonb_array_elements(public.get_public_content() -> 'announcements') as item) q),
  'Pinned notice,Older notice');

-- ================================================================ links and archive
select t12.blocked('a link needs a safe URL',
  $$select public.add_content_item('link', '{"name":"Bad","group":"Academics","url":"javascript:alert(1)"}'::jsonb)$$, '22023');
select public.add_content_item('link', '{"name":"MIS Portal","group":"Academics","icon":"🗂️","desc":"Records","url":"https://misreg.nitt.edu/"}'::jsonb);
select public.add_content_item('archive', '{"type":"paper","title":"Old CT1 paper","year":"2025-26","semester":"Odd Sem","exam":"CT1","date":"2025-10-14","status":"archived","url":"https://example.com/old.pdf"}'::jsonb);
select t12.eq('CR can add a link and an archive item',
  (select ((jsonb_array_length(public.get_public_content() -> 'links'))::text || ':' ||
           (jsonb_array_length(public.get_public_content() -> 'archives'))::text)), '1:1');

select t12.as_anon();
select t12.eq('public payload contains exactly the site-facing arrays and timetable',
  (select (jsonb_array_length(doc -> 'notes')::text || ':' ||
           jsonb_array_length(doc -> 'announcements')::text || ':' ||
           jsonb_array_length(doc -> 'links')::text || ':' ||
           jsonb_array_length(doc -> 'archives')::text)
   from (select public.get_public_content() as doc) q), '2:2:1:1');
select t12.eq('public content never exposes author ids',
  (select (doc::text not like '%"created_by"%' and doc::text not like '%"updated_by"%')::text
   from (select public.get_public_content() as doc) q), 'true');

-- ================================================================ timetable
select t12.as_user('cccccccc-0000-0000-0000-000000001201');
select t12.blocked('the timetable needs all seven days',
  $$select public.set_weekly_timetable('{"Monday":[]}'::jsonb)$$, '22023');
select t12.blocked('a class must end after it starts',
  $$select public.set_weekly_timetable('{"Monday":[{"course":"Physics","start":"10:00","end":"09:00"}],"Tuesday":[],"Wednesday":[],"Thursday":[],"Friday":[],"Saturday":[],"Sunday":[]}'::jsonb)$$, '22023');

select public.set_weekly_timetable('{"Monday":[{"course":"Physics","start":"09:20","end":"10:10"}],"Tuesday":[],"Wednesday":[],"Thursday":[],"Friday":[],"Saturday":[],"Sunday":[]}'::jsonb);
select t12.eq('CR can save a weekly timetable and the public RPC returns it',
  (select public.get_public_content() -> 'timetable' -> 'Monday' -> 0 ->> 'course'), 'Physics');
select t12.as_anon();
select t12.eq('anonymous sees the saved timetable',
  (select public.get_public_content() -> 'timetable' -> 'Monday' -> 0 ->> 'course'), 'Physics');
select t12.as_user('cccccccc-0000-0000-0000-000000001201');
select public.clear_weekly_timetable();
select t12.eq('clearing the timetable returns it to null for the public site',
  (select coalesce(public.get_public_content() ->> 'timetable', '<null>')), '<null>');

-- ================================================================ delete
select public.delete_content_item('note', (select item ->> 'id' from jsonb_array_elements(public.get_public_content() -> 'notes') item limit 1));
select t12.as_service();
select t12.eq('deleting one note removes only that note',
  (select count(*)::text from public.content_items where kind = 'note'), '1');
select t12.as_user('cccccccc-0000-0000-0000-000000001201');
select public.delete_content_item('note', 'zzzzzzzzzzz');
select t12.as_service();
select t12.eq('deleting with an unknown id is a harmless no-op',
  (select count(*)::text from public.content_items where kind = 'note'), '1');

select t12.eq('content write RPCs are security definer with an empty search_path',
  (select count(*)::text from pg_proc
   where proname in ('add_content_item', 'delete_content_item', 'set_weekly_timetable', 'clear_weekly_timetable')
     and prosecdef and proconfig = array['search_path=""']::text[]), '4');
select t12.eq('the public reader is security definer and executable by anonymous',
  (select (prosecdef and proconfig = array['search_path=""']::text[]
           and has_function_privilege('anon', oid, 'execute'))::text
   from pg_proc where proname = 'get_public_content' and pronamespace = 'public'::regnamespace), 'true');

rollback;
