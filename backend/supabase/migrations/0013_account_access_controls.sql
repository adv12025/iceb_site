-- ============================================================================
-- 0013: class-rep account access controls
--   * CR can list every account (role + active flag)
--   * CR can promote/demote another account (student <-> class rep)
--   * CR can disable/re-enable another account
--   * CR can set the forced-password-change flag
--   * nobody can demote or disable their own account through these RPCs
-- ============================================================================

create function public.list_students()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if v_uid is null or not exists (
    select 1 from public.profiles
    where id = v_uid and role = 'cr' and is_active
  ) then
    raise exception 'only an active CR can list accounts' using errcode = '42501';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'rollNo', profile.roll_no,
        'name', profile.display_name,
        'role', profile.role,
        'isActive', profile.is_active,
        'mustChangePassword', profile.must_change_password
      )
      order by profile.roll_no
    ),
    '[]'::jsonb
  ) into v_result
  from public.profiles as profile;

  return v_result;
end;
$$;

revoke all on function public.list_students() from public, anon, authenticated;
grant execute on function public.list_students() to authenticated;

create function public.set_student_role(p_roll_no text, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_target uuid;
  v_current text;
  v_roll text := btrim(coalesce(p_roll_no, ''));
begin
  if v_uid is null or not exists (
    select 1 from public.profiles
    where id = v_uid and role = 'cr' and is_active
  ) then
    raise exception 'only an active CR can change a role' using errcode = '42501';
  end if;

  if p_role is null or p_role not in ('student', 'cr') or v_roll = '' or char_length(v_roll) > 40 then
    raise exception 'invalid role change' using errcode = '22023';
  end if;

  select id, role into v_target, v_current
  from public.profiles
  where roll_no = v_roll;

  if v_target is null then
    raise exception 'no account has that roll number' using errcode = '22023';
  end if;

  if v_target = v_uid then
    raise exception 'you cannot change your own role' using errcode = '42501';
  end if;

  if v_current = 'cr' and p_role = 'student' then
    if not exists (
      select 1 from public.profiles
      where role = 'cr' and is_active and id <> v_target
    ) then
      raise exception 'the class must keep at least one active CR' using errcode = '22023';
    end if;
  end if;

  update public.profiles set role = p_role where id = v_target;
end;
$$;

revoke all on function public.set_student_role(text, text) from public, anon, authenticated;
grant execute on function public.set_student_role(text, text) to authenticated;

create function public.set_student_active(p_roll_no text, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_target uuid;
  v_role text;
  v_roll text := btrim(coalesce(p_roll_no, ''));
begin
  if v_uid is null or not exists (
    select 1 from public.profiles
    where id = v_uid and role = 'cr' and is_active
  ) then
    raise exception 'only an active CR can change account access' using errcode = '42501';
  end if;

  if p_active is null or v_roll = '' or char_length(v_roll) > 40 then
    raise exception 'invalid access change' using errcode = '22023';
  end if;

  select id, role into v_target, v_role
  from public.profiles
  where roll_no = v_roll;

  if v_target is null then
    raise exception 'no account has that roll number' using errcode = '22023';
  end if;

  if v_target = v_uid then
    raise exception 'you cannot change your own access' using errcode = '42501';
  end if;

  if v_role = 'cr' and p_active = false
     and not exists (
       select 1 from public.profiles
       where role = 'cr' and is_active and id <> v_target
     ) then
    raise exception 'the class must keep at least one active CR' using errcode = '22023';
  end if;

  update public.profiles set is_active = p_active where id = v_target;
end;
$$;

revoke all on function public.set_student_active(text, boolean) from public, anon, authenticated;
grant execute on function public.set_student_active(text, boolean) to authenticated;

create function public.set_student_must_change(p_roll_no text, p_must_change boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_target uuid;
  v_roll text := btrim(coalesce(p_roll_no, ''));
begin
  if v_uid is null or not exists (
    select 1 from public.profiles
    where id = v_uid and role = 'cr' and is_active
  ) then
    raise exception 'only an active CR can change the password flag' using errcode = '42501';
  end if;

  if p_must_change is null or v_roll = '' or char_length(v_roll) > 40 then
    raise exception 'invalid password flag change' using errcode = '22023';
  end if;

  select id into v_target from public.profiles where roll_no = v_roll;

  if v_target is null then
    raise exception 'no account has that roll number' using errcode = '22023';
  end if;

  update public.profiles set must_change_password = p_must_change where id = v_target;
end;
$$;

revoke all on function public.set_student_must_change(text, boolean) from public, anon, authenticated;
grant execute on function public.set_student_must_change(text, boolean) to authenticated;
