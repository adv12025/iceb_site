-- ============================================================================
-- 0012: online content publishing
--   * notes, announcements, links and archive items live in Postgres
--   * one weekly timetable override lives in content_settings
--   * public read RPC; every write is CR-only and validated
--   * no service key, no filesystem and no git access from the browser
-- ============================================================================

create table public.content_items (
  id text primary key,
  kind text not null check (kind in ('note', 'announcement', 'link', 'archive')),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create index content_items_kind_created_idx
  on public.content_items (kind, created_at);

create table public.content_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default clock_timestamp()
);

alter table public.content_items enable row level security;
alter table public.content_settings enable row level security;
revoke all on public.content_items from public, anon, authenticated, service_role;
revoke all on public.content_settings from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.content_items to service_role;
grant select, insert, update, delete on public.content_settings to service_role;

-- ----------------------------------------------------------------------------
-- helpers
-- ----------------------------------------------------------------------------
create function public.content_safe_url(p_url text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_url is not null
     and char_length(p_url) <= 2000
     and (
       p_url ~* '^https?://[^\s]+$'
       or p_url ~ '^/?files/[^\s]+$'
       or p_url ~* '^https://[a-z0-9.-]+\.supabase\.co/storage/v1/object/public/content/[^\s]+$'
     );
$$;

revoke all on function public.content_safe_url(text) from public, anon, authenticated;

-- Validate one item before it is stored. Text is rendered as text by the site;
-- the URL check is the important security boundary (no javascript:/data: links).
create function public.validate_content_item(p_kind text, p_data jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_text text;
begin
  if p_data is null or jsonb_typeof(p_data) is distinct from 'object' then
    raise exception 'content must be an object' using errcode = '22023';
  end if;

  if pg_column_size(p_data) > 20000 then
    raise exception 'content is too large' using errcode = '22023';
  end if;

  if p_kind = 'note' then
    if coalesce(char_length(btrim(p_data ->> 'semester')), 0) not between 1 and 40
       or coalesce(char_length(btrim(p_data ->> 'subject')), 0) not between 1 and 80
       or coalesce(char_length(btrim(p_data ->> 'title')), 0) not between 1 and 160
       or coalesce(p_data ->> 'type', '') not in ('notes', 'slides', 'pyq', 'assignment', 'lab', 'other')
       or not public.content_safe_url(p_data ->> 'url') then
      raise exception 'invalid note' using errcode = '22023';
    end if;

    if coalesce(char_length(p_data ->> 'code'), 0) > 20 then
      raise exception 'note code is too long' using errcode = '22023';
    end if;

    if p_data ->> 'type' in ('notes', 'slides') then
      if coalesce(p_data ->> 'cycle', '') not in ('CT1', 'CT2', 'End Sem')
         or coalesce(char_length(btrim(p_data ->> 'unit')), 0) not between 1 and 60 then
        raise exception 'notes and slides need a cycle test and unit' using errcode = '22023';
      end if;
    end if;

  elsif p_kind = 'announcement' then
    if coalesce(char_length(btrim(p_data ->> 'title')), 0) not between 1 and 160
       or coalesce(p_data ->> 'date', '') !~ '^\d{4}-\d{2}-\d{2}$'
       or coalesce(char_length(p_data ->> 'tag'), 0) not between 1 and 40
       or coalesce(char_length(p_data ->> 'body'), 0) > 4000
       or coalesce(char_length(p_data ->> 'contacts'), 0) > 500
       or coalesce(char_length(p_data ->> 'achievements'), 0) > 1000
       or coalesce(char_length(p_data ->> 'linkLabel'), 0) > 60
       or coalesce(char_length(p_data ->> 'venue'), 0) > 120
       or coalesce(char_length(p_data ->> 'eventTime'), 0) > 20 then
      raise exception 'invalid announcement' using errcode = '22023';
    end if;

    if nullif(btrim(coalesce(p_data ->> 'link', '')), '') is not null
       and not public.content_safe_url(p_data ->> 'link') then
      raise exception 'announcement link must use http(s) or files/' using errcode = '22023';
    end if;

    if nullif(btrim(coalesce(p_data ->> 'clubId', '')), '') is not null
       and coalesce(p_data ->> 'clubId', '') !~ '^[a-z0-9-]{1,40}$' then
      raise exception 'invalid club id' using errcode = '22023';
    end if;

    if nullif(btrim(coalesce(p_data ->> 'eventDate', '')), '') is not null
       and coalesce(p_data ->> 'eventDate', '') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'invalid event date' using errcode = '22023';
    end if;

  elsif p_kind = 'link' then
    if coalesce(char_length(btrim(p_data ->> 'name')), 0) not between 1 and 80
       or coalesce(char_length(btrim(p_data ->> 'group')), 0) not between 1 and 40
       or coalesce(char_length(p_data ->> 'desc'), 0) > 300
       or coalesce(char_length(p_data ->> 'icon'), 0) > 8
       or not public.content_safe_url(p_data ->> 'url') then
      raise exception 'invalid link' using errcode = '22023';
    end if;

  elsif p_kind = 'archive' then
    if coalesce(p_data ->> 'type', '') not in ('paper', 'slides', 'announcement', 'notice', 'other')
       or coalesce(char_length(btrim(p_data ->> 'title')), 0) not between 1 and 160
       or coalesce(char_length(btrim(p_data ->> 'year')), 0) not between 1 and 20
       or coalesce(p_data ->> 'date', '') !~ '^\d{4}-\d{2}-\d{2}$'
       or coalesce(p_data ->> 'status', '') not in ('archived', 'retired')
       or coalesce(char_length(p_data ->> 'semester'), 0) > 40
       or coalesce(char_length(p_data ->> 'exam'), 0) > 60 then
      raise exception 'invalid archive item' using errcode = '22023';
    end if;

    if nullif(btrim(coalesce(p_data ->> 'url', '')), '') is not null
       and not public.content_safe_url(p_data ->> 'url') then
      raise exception 'archive link must use http(s) or files/' using errcode = '22023';
    end if;

  else
    raise exception 'unknown content kind' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.validate_content_item(text, jsonb) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- CR-only writes
-- ----------------------------------------------------------------------------
create function public.add_content_item(p_kind text, p_data jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id text;
  v_data jsonb;
begin
  if v_uid is null or not exists (
    select 1 from public.profiles
    where id = v_uid and role = 'cr' and is_active
  ) then
    raise exception 'only an active CR can add content' using errcode = '42501';
  end if;

  if p_kind is null or p_kind not in ('note', 'announcement', 'link', 'archive') then
    raise exception 'unknown content kind' using errcode = '22023';
  end if;

  v_data := coalesce(p_data, '{}'::jsonb) - 'id' - 'created_at' - 'createdAt' - 'created_by';
  perform public.validate_content_item(p_kind, v_data);

  v_id := coalesce(nullif(btrim(p_data ->> 'id'), ''), substr(md5(random()::text || clock_timestamp()::text), 1, 11));
  if v_id !~ '^[a-z0-9]{6,40}$' then
    raise exception 'invalid content id' using errcode = '22023';
  end if;

  insert into public.content_items (id, kind, data, created_by)
  values (v_id, p_kind, v_data, v_uid);

  return v_id;
end;
$$;

revoke all on function public.add_content_item(text, jsonb) from public, anon, authenticated;
grant execute on function public.add_content_item(text, jsonb) to authenticated;

create function public.delete_content_item(p_kind text, p_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (
    select 1 from public.profiles
    where id = v_uid and role = 'cr' and is_active
  ) then
    raise exception 'only an active CR can delete content' using errcode = '42501';
  end if;

  if p_kind is null or p_kind not in ('note', 'announcement', 'link', 'archive')
     or p_id is null or p_id !~ '^[a-z0-9]{6,40}$' then
    raise exception 'invalid content item' using errcode = '22023';
  end if;

  delete from public.content_items where kind = p_kind and id = p_id;
end;
$$;

revoke all on function public.delete_content_item(text, text) from public, anon, authenticated;
grant execute on function public.delete_content_item(text, text) to authenticated;

-- ----------------------------------------------------------------------------
-- CR-only timetable override
-- ----------------------------------------------------------------------------
create function public.set_weekly_timetable(p_timetable jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_day text;
  v_entry jsonb;
begin
  if v_uid is null or not exists (
    select 1 from public.profiles
    where id = v_uid and role = 'cr' and is_active
  ) then
    raise exception 'only an active CR can change the timetable' using errcode = '42501';
  end if;

  if p_timetable is null or jsonb_typeof(p_timetable) is distinct from 'object'
     or pg_column_size(p_timetable) > 30000 then
    raise exception 'invalid timetable' using errcode = '22023';
  end if;

  foreach v_day in array array['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] loop
    if jsonb_typeof(p_timetable -> v_day) is distinct from 'array' then
      raise exception 'timetable is missing %', v_day using errcode = '22023';
    end if;

    if jsonb_array_length(p_timetable -> v_day) > 20 then
      raise exception 'too many classes on %', v_day using errcode = '22023';
    end if;

    for v_entry in select value from jsonb_array_elements(p_timetable -> v_day) loop
      if jsonb_typeof(v_entry) is distinct from 'object'
         or coalesce(char_length(btrim(v_entry ->> 'course')), 0) not between 1 and 80
         or (v_entry ->> 'start') !~ '^([01]\d|2[0-3]):[0-5]\d$'
         or (v_entry ->> 'end') !~ '^([01]\d|2[0-3]):[0-5]\d$'
         or (v_entry ->> 'start') >= (v_entry ->> 'end') then
        raise exception 'invalid class on %', v_day using errcode = '22023';
      end if;
    end loop;
  end loop;

  insert into public.content_settings (key, value, updated_by, updated_at)
  values ('timetable', p_timetable, v_uid, clock_timestamp())
  on conflict (key) do update
    set value = excluded.value,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at;
end;
$$;

revoke all on function public.set_weekly_timetable(jsonb) from public, anon, authenticated;
grant execute on function public.set_weekly_timetable(jsonb) to authenticated;

create function public.clear_weekly_timetable()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (
    select 1 from public.profiles
    where id = v_uid and role = 'cr' and is_active
  ) then
    raise exception 'only an active CR can change the timetable' using errcode = '42501';
  end if;

  delete from public.content_settings where key = 'timetable';
end;
$$;

revoke all on function public.clear_weekly_timetable() from public, anon, authenticated;
grant execute on function public.clear_weekly_timetable() to authenticated;

-- ----------------------------------------------------------------------------
-- Public read: exactly the content.json shape the site already understands.
-- ----------------------------------------------------------------------------
create function public.get_public_content()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  select jsonb_build_object(
    'initialized', exists (
      select 1 from public.content_settings
      where key = 'content_initialized' and value = 'true'::jsonb
    ),
    'announcements', coalesce((
      select jsonb_agg(item order by pinned desc nulls last, item_date desc nulls last, created_at desc)
      from (
        select data || jsonb_build_object('id', id) as item,
               ((data -> 'pinned') = 'true'::jsonb) as pinned,
               nullif(data ->> 'date', '') as item_date,
               created_at
        from public.content_items
        where kind = 'announcement'
      ) as rows
    ), '[]'::jsonb),
    'notes', coalesce((
      select jsonb_agg(data || jsonb_build_object('id', id) order by created_at, id)
      from public.content_items
      where kind = 'note'
    ), '[]'::jsonb),
    'links', coalesce((
      select jsonb_agg(data || jsonb_build_object('id', id) order by created_at, id)
      from public.content_items
      where kind = 'link'
    ), '[]'::jsonb),
    'archives', coalesce((
      select jsonb_agg(data || jsonb_build_object('id', id) order by (data ->> 'date') desc nulls last, created_at desc)
      from public.content_items
      where kind = 'archive'
    ), '[]'::jsonb),
    'timetable', (
      select value from public.content_settings where key = 'timetable'
    )
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.get_public_content() from public, anon, authenticated;
grant execute on function public.get_public_content() to anon, authenticated;
