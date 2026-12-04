-- Tests for 0007_editable_assessment_courses.sql. All fixtures, role switches,
-- configuration changes, and raw marks are rolled back with this transaction.

begin;

create schema t7;
grant usage on schema t7 to anon, authenticated, service_role;

create function t7.eq(label text, got text, want text) returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'FAIL %: got [%] expected [%]', label, got, want;
  end if;
  raise notice 'PASS  %', label;
end $$;

create function t7.blocked(label text, stmt text, want_state text default null) returns void language plpgsql as $$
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

create function t7.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  execute 'set local role authenticated';
end $$;

create function t7.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
end $$;

-- Build a complete object from only currently active subjects. This deliberately
-- follows display_order so the same helper also verifies newly selected maxima.
create function t7.payload(p_assessment text, p_total numeric)
returns jsonb language plpgsql as $$
declare
  subject record;
  remaining numeric := p_total;
  value numeric;
  result jsonb := '{}'::jsonb;
begin
  if p_total is null or p_total < 0 then
    raise exception 'invalid test total %', p_total;
  end if;
  for subject in
    select course, max_score
    from public.assessment_courses
    where assessment = p_assessment and is_active
    order by display_order
  loop
    value := least(greatest(remaining, 0::numeric), subject.max_score);
    result := jsonb_set(result, array[subject.course], to_jsonb(value), true);
    remaining := remaining - value;
  end loop;
  if remaining <> 0 or not exists (
    select 1 from public.assessment_courses
    where assessment = p_assessment and is_active
  ) then
    raise exception 'test total % exceeds the configured maximum', p_total;
  end if;
  return result;
end $$;

insert into auth.users (id, email, encrypted_password) values
  ('cccccccc-0000-0000-0000-000000000071', '107125100@iceb.local', 'hash-cr-7'),
  ('cccccccc-0000-0000-0000-000000000072', '107125101@iceb.local', 'hash-inactive-cr-7'),
  ('aaaaaaaa-0000-0000-0000-000000000071', '107125102@iceb.local', 'hash-a-7'),
  ('bbbbbbbb-0000-0000-0000-000000000072', '107125103@iceb.local', 'hash-b-7'),
  ('dddddddd-0000-0000-0000-000000000073', '107125104@iceb.local', 'hash-d-7'),
  ('eeeeeeee-0000-0000-0000-000000000074', '107125105@iceb.local', 'hash-inactive-student-7'),
  ('ffffffff-0000-0000-0000-000000000075', '107125106@iceb.local', 'hash-no-profile-7');

insert into public.profiles (id, roll_no, role, is_active) values
  ('cccccccc-0000-0000-0000-000000000071', '107125100', 'cr', true),
  ('cccccccc-0000-0000-0000-000000000072', '107125101', 'cr', false),
  ('aaaaaaaa-0000-0000-0000-000000000071', '107125102', 'student', true),
  ('bbbbbbbb-0000-0000-0000-000000000072', '107125103', 'student', true),
  ('dddddddd-0000-0000-0000-000000000073', '107125104', 'student', true),
  ('eeeeeeee-0000-0000-0000-000000000074', '107125105', 'student', false);

-- D has a high-scoring partial CT1 submission (the first four subjects). After
-- the fifth is deactivated D becomes complete without any new/raw hidden row.
insert into public.assessment_marks (user_id, assessment, course, score)
select 'dddddddd-0000-0000-0000-000000000073', assessment, course, max_score
from public.assessment_courses
where assessment = 'CT1' and display_order <= 4;

-- ================================================================ schema and private editor authorization
select t7.eq('editable course column keeps every initial subject active',
  (select count(*)::text || ':' || count(*) filter (where is_active)::text
   from public.assessment_courses), '11:11');
select t7.eq('new editor RPCs have only their intended arguments',
  pg_get_function_identity_arguments('public.get_assessment_config(text)'::regprocedure) || '|' ||
  pg_get_function_identity_arguments('public.update_assessment_courses(text,jsonb)'::regprocedure),
  'p_assessment text|p_assessment text, p_courses jsonb');

select t7.as_anon();
select t7.blocked('anonymous cannot read CR editor config',
  $$select public.get_assessment_config('CT1')$$, '42501');
select t7.blocked('anonymous cannot edit assessment subjects',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Physics","max_score":20}]'::jsonb)$$, '42501');

reset role;
select t7.as_user('aaaaaaaa-0000-0000-0000-000000000071');
select t7.blocked('student cannot read CR editor config',
  $$select public.get_assessment_config('CT1')$$, '42501');
select t7.blocked('student cannot deactivate a subject through the editor RPC',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Physics","max_score":20}]'::jsonb)$$, '42501');
select t7.blocked('student authorization precedes stage and payload validation',
  $$select public.update_assessment_courses('ALL', '[]'::jsonb)$$, '42501');
select t7.blocked('student cannot bypass the editor with a direct config UPDATE',
  $$update public.assessment_courses set is_active = false$$, '42501');

reset role;
select t7.as_user('cccccccc-0000-0000-0000-000000000072');
select t7.blocked('inactive CR cannot read CR editor config',
  $$select public.get_assessment_config('CT1')$$, '42501');
select t7.blocked('inactive CR cannot edit assessment subjects',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Physics","max_score":20}]'::jsonb)$$, '42501');

reset role;
select t7.as_user('eeeeeeee-0000-0000-0000-000000000074');
select t7.blocked('inactive student cannot edit assessment subjects',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Physics","max_score":20}]'::jsonb)$$, '42501');

reset role;
select t7.as_user('ffffffff-0000-0000-0000-000000000075');
select t7.blocked('auth user without a profile cannot read CR editor config',
  $$select public.get_assessment_config('CT1')$$, '42501');
select t7.blocked('auth user without a profile cannot edit assessment subjects',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Physics","max_score":20}]'::jsonb)$$, '42501');

reset role;
select t7.as_user('cccccccc-0000-0000-0000-000000000071');
select t7.eq('CR editor returns five complete privacy-safe CT1 config objects',
  (select count(*)::text || ':' || bool_and(
       item->>'assessment' = 'CT1'
       and jsonb_typeof(item->'max_score') = 'number'
       and jsonb_typeof(item->'is_active') = 'boolean'
       and (select count(*) from jsonb_object_keys(item)) = 5
       and item ? 'assessment' and item ? 'course' and item ? 'max_score'
       and item ? 'is_active' and item ? 'display_order'
       and not item ? 'user_id' and not item ? 'updated_by')::text
   from (select public.get_assessment_config('CT1') as config) as result,
        lateral jsonb_array_elements(config) as entries(item)), '5:true');
select t7.eq('CR editor can independently read all six CT2 rows',
  (select count(*)::text || ':' ||
          sum((item->>'max_score')::numeric)::text
   from (select public.get_assessment_config('CT2') as config) as result,
        lateral jsonb_array_elements(config) as entries(item)), '6:160');
select t7.blocked('config reader rejects ALL rather than treating it as an editable stage',
  $$select public.get_assessment_config('ALL')$$, '22023');
select t7.blocked('config reader rejects an unknown assessment',
  $$select public.get_assessment_config('MIDSEM')$$, '22023');
select t7.blocked('config reader rejects a NULL assessment',
  $$select public.get_assessment_config(null::text)$$, '22023');

-- ================================================================ original submissions and invalid-save atomicity
select public.set_assessment_open('CT1', true);
reset role;
select t7.as_user('aaaaaaaa-0000-0000-0000-000000000071');
select public.submit_assessment_marks('CT1', t7.payload('CT1', 95));
reset role;
select t7.as_user('bbbbbbbb-0000-0000-0000-000000000072');
select public.submit_assessment_marks('CT1', t7.payload('CT1', 70));

reset role;
select t7.as_user('dddddddd-0000-0000-0000-000000000073');
select t7.eq('partial D is incomplete before subject deactivation',
  (select (j->>'submittedCourses') || ':' || (j->>'requiredCourses') || ':' ||
          (j->>'complete') || ':' || (j->>'maximum')
   from (select public.get_my_assessment_result('CT1') as j) as result),
  '4:5:false:110');
select t7.eq('initial class excludes partial D and ranks only A and B',
  (select (j->>'studentCount') || ':' || (j->>'classAverage')
   from (select public.get_my_assessment_result('CT1') as j) as result), '2:82.50');

reset role;
create temporary table assessment_editor_before as
select course.assessment, course.course, course.max_score, course.is_active,
       course.display_order, win.is_open, win.updated_by, win.updated_at
from public.assessment_courses as course
join public.assessment_windows as win using (assessment);
create temporary table preserved_a_inactive_mark as
select score, updated_at
from public.assessment_marks
where user_id = 'aaaaaaaa-0000-0000-0000-000000000071'
  and assessment = 'CT1' and course = 'Introduction to Computer Programming';

select t7.as_user('cccccccc-0000-0000-0000-000000000071');
select t7.blocked('editor rejects NULL course array',
  $$select public.update_assessment_courses('CT1', null::jsonb)$$, '22023');
select t7.blocked('editor rejects JSON null instead of an array',
  $$select public.update_assessment_courses('CT1', 'null'::jsonb)$$, '22023');
select t7.blocked('editor rejects an object instead of an array',
  $$select public.update_assessment_courses('CT1', '{}'::jsonb)$$, '22023');
select t7.blocked('editor rejects empty selection rather than requiring zero subjects',
  $$select public.update_assessment_courses('CT1', '[]'::jsonb)$$, '22023');
select t7.blocked('editor rejects a non-object array element',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Physics","max_score":20}, 3]'::jsonb)$$, '22023');
select t7.blocked('editor rejects an entry without course',
  $$select public.update_assessment_courses('CT1', '[{"max_score":20}]'::jsonb)$$, '22023');
select t7.blocked('editor rejects an entry without max_score',
  $$select public.update_assessment_courses('CT1', '[{"course":"Physics"}]'::jsonb)$$, '22023');
select t7.blocked('editor rejects injected user_id and every extra subject field',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Physics","max_score":20,"user_id":"aaaaaaaa-0000-0000-0000-000000000071"}]'::jsonb)$$, '22023');
select t7.blocked('editor rejects an injected is_active field',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Physics","max_score":20,"is_active":true}]'::jsonb)$$, '22023');
select t7.blocked('editor rejects arbitrary extra assessment field',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Physics","max_score":20,"assessment":"CT2"}]'::jsonb)$$, '22023');
select t7.blocked('editor rejects a duplicate canonical subject',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Physics","max_score":20},{"course":"Physics","max_score":30}]'::jsonb)$$, '22023');
select t7.blocked('editor rejects an unknown arbitrary subject',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Chemistry","max_score":20}]'::jsonb)$$, '22023');
select t7.blocked('editor cannot import another stage canonical subject',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Energy and Environmental Engineering","max_score":50}]'::jsonb)$$, '22023');
select t7.blocked('editor enforces the current stage subject count cap',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Linear Algebra & Calculus","max_score":20},
      {"course":"Physics","max_score":20},
      {"course":"Basics of Civil Engineering","max_score":20},
      {"course":"Basics of Mechanical Engineering","max_score":20},
      {"course":"Introduction to Computer Programming","max_score":30},
      {"course":"Extra Sixth","max_score":10}]'::jsonb)$$, '22023');
select t7.blocked('editor rejects non-string course name',
  $$select public.update_assessment_courses('CT1',
    '[{"course":7,"max_score":20}]'::jsonb)$$, '22023');
select t7.blocked('editor rejects numeric-looking max_score string',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Physics","max_score":"20"}]'::jsonb)$$, '22023');
select t7.blocked('editor rejects null maximum',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Physics","max_score":null}]'::jsonb)$$, '22023');
select t7.blocked('editor rejects zero maximum',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Physics","max_score":0}]'::jsonb)$$, '22023');
select t7.blocked('editor rejects negative maximum',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Physics","max_score":-1}]'::jsonb)$$, '22023');
select t7.blocked('editor rejects maximum above 1000',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Physics","max_score":1000.01}]'::jsonb)$$, '22023');
select t7.blocked('editor rejects excessively large finite numeric maximum',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Physics","max_score":1e308}]'::jsonb)$$, '22023');
select t7.blocked('later bad entry cannot partially save an earlier valid entry',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Physics","max_score":99},
      {"course":"Linear Algebra & Calculus","max_score":0}]'::jsonb)$$, '22023');
select t7.blocked('editor refuses ALL as an update stage',
  $$select public.update_assessment_courses('ALL',
    '[{"course":"Physics","max_score":20}]'::jsonb)$$, '22023');
select t7.blocked('editor rejects unknown update stage',
  $$select public.update_assessment_courses('MIDSEM',
    '[{"course":"Physics","max_score":20}]'::jsonb)$$, '22023');
select t7.blocked('editor rejects NULL update stage',
  $$select public.update_assessment_courses(null::text,
    '[{"course":"Physics","max_score":20}]'::jsonb)$$, '22023');
select t7.blocked('editor has no third target-user argument',
  $$select public.update_assessment_courses('CT1',
    '[{"course":"Physics","max_score":20}]'::jsonb,
    'aaaaaaaa-0000-0000-0000-000000000071'::uuid)$$, '42883');

reset role;
select t7.eq('every invalid save leaves all config flags maxima order and windows untouched',
  (select count(*)::text from (
    ((select * from assessment_editor_before)
     except
     (select course.assessment, course.course, course.max_score, course.is_active,
             course.display_order, win.is_open, win.updated_by, win.updated_at
      from public.assessment_courses as course
      join public.assessment_windows as win using (assessment)))
    union all
    ((select course.assessment, course.course, course.max_score, course.is_active,
             course.display_order, win.is_open, win.updated_by, win.updated_at
      from public.assessment_courses as course
      join public.assessment_windows as win using (assessment))
     except
     (select * from assessment_editor_before))
  ) as changed), '0');
select t7.eq('invalid saves also preserve every raw CT1 fixture row and score',
  (select count(*)::text || ':' || sum(score)::text
   from public.assessment_marks where assessment = 'CT1'), '14:245');
select t7.eq('CT1 remains open after every invalid save',
  (select is_open::text from public.assessment_windows where assessment = 'CT1'), 'true');

-- ================================================================ valid save: maxima, deactivation, closure, and results
select t7.as_user('cccccccc-0000-0000-0000-000000000071');
select public.update_assessment_courses('CT1', '[
  {"course":"Physics","max_score":40},
  {"course":"Linear Algebra & Calculus","max_score":30},
  {"course":"Basics of Civil Engineering","max_score":35},
  {"course":"Basics of Mechanical Engineering","max_score":25}
]'::jsonb);
select t7.blocked('valid save closes the edited stage before any resubmission',
  $$select public.submit_assessment_marks('CT1', t7.payload('CT1', 80))$$,
  '42501');

reset role;
select t7.eq('valid save records CR audit and closes only CT1',
  (select is_open::text || ':' || updated_by::text
   from public.assessment_windows where assessment = 'CT1'),
  'false:cccccccc-0000-0000-0000-000000000071');
select t7.eq('CT2 window and all six CT2 configs remain independently unchanged',
  (select win.is_open::text || ':' || count(course.course)::text || ':' ||
          sum(course.max_score)::text || ':' ||
          bool_and(course.is_active)::text
   from public.assessment_windows as win
   join public.assessment_courses as course using (assessment)
   where win.assessment = 'CT2'
   group by win.is_open), 'false:6:160:true');
select t7.eq('all physical CT1 course rows survive and only the fifth is inactive',
  (select count(*)::text || ':' || count(*) filter (where is_active)::text || ':' ||
          sum(max_score) filter (where is_active)::text
   from public.assessment_courses where assessment = 'CT1'), '5:4:130');
select t7.eq('inactive course retains its previous maximum instead of being deleted',
  (select is_active::text || ':' || max_score::text || ':' || display_order::text
   from public.assessment_courses
   where assessment = 'CT1' and course = 'Introduction to Computer Programming'),
  'false:30:5');
select t7.eq('selected list order is preserved and inactive row follows it',
  (select string_agg(course || ':' || max_score::text || ':' || display_order::text,
                     ',' order by display_order)
   from public.assessment_courses where assessment = 'CT1'),
  'Physics:40:1,Linear Algebra & Calculus:30:2,Basics of Civil Engineering:35:3,Basics of Mechanical Engineering:25:4,Introduction to Computer Programming:30:5');
select t7.eq('deactivation preserves every raw A mark including inactive subject score',
  (select count(*)::text || ':' || sum(score)::text || ':' ||
          max(score) filter (where course = 'Introduction to Computer Programming')::text
   from public.assessment_marks
   where user_id = 'aaaaaaaa-0000-0000-0000-000000000071' and assessment = 'CT1'),
  '5:95:15');
select t7.eq('deactivation preserves D partial raw rows before it becomes a completer',
  (select count(*)::text || ':' || sum(score)::text
   from public.assessment_marks
   where user_id = 'dddddddd-0000-0000-0000-000000000073' and assessment = 'CT1'),
  '4:80');

select t7.as_user('aaaaaaaa-0000-0000-0000-000000000071');
select t7.eq('A current result uses only four active raw rows and new maximum 130',
  (select (j->>'submittedCourses') || ':' || (j->>'requiredCourses') || ':' ||
          (j->>'total') || ':' || (j->>'maximum') || ':' || (j->>'complete') || ':' ||
          jsonb_array_length(j->'marks')::text || ':' ||
          jsonb_array_length(j->'courses')::text
   from (select public.get_my_assessment_result('CT1') as j) as result),
  '4:4:80:130:true:4:4');
reset role;
select t7.as_user('cccccccc-0000-0000-0000-000000000071');
select t7.eq('CR editor still returns inactive config so it can later be reactivated',
  (select count(*)::text || ':' ||
          count(*) filter (where item->>'is_active' = 'false')::text
   from (select public.get_assessment_config('CT1') as config) as result,
        lateral jsonb_array_elements(config) as entries(item)), '5:1');

reset role;
select t7.as_user('aaaaaaaa-0000-0000-0000-000000000071');
select t7.eq('result course array contains only exact active assessment/course/max objects',
  (select sum((config->>'max')::numeric)::text || ':' || bool_and(
       config->>'assessment' = 'CT1'
       and config->>'course' <> 'Introduction to Computer Programming'
       and jsonb_typeof(config->'max') = 'number'
       and (select count(*) from jsonb_object_keys(config)) = 3
       and config ? 'assessment' and config ? 'course' and config ? 'max'
       and not config ? 'user_id' and not config ? 'score'
       and not config ? 'max_score' and not config ? 'is_active'
       and not config ? 'updated_by')::text
   from (select public.get_my_assessment_result('CT1') as j) as result,
        lateral jsonb_array_elements(j->'courses') as entries(config)), '130:true');
select t7.eq('own marks array omits preserved inactive subject until reactivation',
  (select count(*)::text || ':' || sum((mark->>'score')::numeric)::text || ':' ||
          bool_and(mark->>'course' <> 'Introduction to Computer Programming')::text
   from (select public.get_my_assessment_result('CT1') as j) as result,
        lateral jsonb_array_elements(j->'marks') as entries(mark)), '4:80:true');
select t7.eq('deactivation makes partial D a new current class completer',
  (select (j->>'studentCount') || ':' || (j->>'classAverage')
   from (select public.get_my_assessment_result('CT1') as j) as result), '3:76.67');
select t7.eq('ALL requirements and courses also exclude only the inactive CT1 subject',
  (select (j->>'requiredCourses') || ':' || (j->>'maximum') || ':' ||
          jsonb_array_length(j->'courses')::text || ':' ||
          count(*) filter (where config->>'assessment' = 'CT2')::text
   from (select public.get_my_assessment_result('ALL') as j) as result,
        lateral jsonb_array_elements(j->'courses') as entries(config)
   group by j), '10:290:10:6');

reset role;
select t7.as_user('dddddddd-0000-0000-0000-000000000073');
select t7.eq('D is now complete solely because inactive subject is no longer required',
  (select (j->>'submittedCourses') || ':' || (j->>'requiredCourses') || ':' ||
          (j->>'total') || ':' || (j->>'maximum') || ':' || (j->>'complete')
   from (select public.get_my_assessment_result('CT1') as j) as result),
  '4:4:80:130:true');

-- ================================================================ changed submission contract and reactivation
reset role;
select t7.as_user('cccccccc-0000-0000-0000-000000000071');
select public.set_assessment_open('CT1', true);
reset role;
select t7.as_user('aaaaaaaa-0000-0000-0000-000000000071');
select t7.blocked('submission including an inactive preserved subject is rejected',
  $$select public.submit_assessment_marks('CT1',
    t7.payload('CT1', 80) || '{"Introduction to Computer Programming":15}'::jsonb)$$,
  '22023');
select t7.blocked('submission missing a newly required active subject is rejected',
  $$select public.submit_assessment_marks('CT1', t7.payload('CT1', 80) - 'Physics')$$,
  '22023');
select t7.blocked('submission range validation uses the newly edited maximum',
  $$select public.submit_assessment_marks('CT1',
    jsonb_set(t7.payload('CT1', 100), '{Physics}', '41'::jsonb))$$, '22023');

reset role;
select t7.as_user('dddddddd-0000-0000-0000-000000000073');
select public.submit_assessment_marks('CT1', t7.payload('CT1', 80));
select t7.eq('complete new active-only object succeeds without resurrecting inactive raw row',
  (select count(*)::text || ':' || sum(score)::text || ':' ||
          count(*) filter (where course = 'Introduction to Computer Programming')::text
   from public.assessment_marks
   where user_id = 'dddddddd-0000-0000-0000-000000000073' and assessment = 'CT1'),
  '4:80:0');

reset role;
select t7.as_user('cccccccc-0000-0000-0000-000000000071');
select public.update_assessment_courses('CT1', '[
  {"course":"Physics","max_score":40},
  {"course":"Linear Algebra & Calculus","max_score":30},
  {"course":"Basics of Civil Engineering","max_score":35},
  {"course":"Basics of Mechanical Engineering","max_score":25},
  {"course":"Introduction to Computer Programming","max_score":45}
]'::jsonb);

reset role;
select t7.eq('reactivation is itself a valid save and closes reopened CT1 again',
  (select is_open::text || ':' || updated_by::text
   from public.assessment_windows where assessment = 'CT1'),
  'false:cccccccc-0000-0000-0000-000000000071');
select t7.eq('reactivation restores active config and supplies its newly saved maximum',
  (select count(*) filter (where is_active)::text || ':' ||
          sum(max_score) filter (where is_active)::text || ':' ||
          max(max_score) filter (where course = 'Introduction to Computer Programming')::text
   from public.assessment_courses where assessment = 'CT1'), '5:175:45');
select t7.eq('A preserved inactive raw row has neither score nor timestamp mutation',
  (select count(*)::text
   from preserved_a_inactive_mark as prior
   join public.assessment_marks as current
     on current.user_id = 'aaaaaaaa-0000-0000-0000-000000000071'
    and current.assessment = 'CT1'
    and current.course = 'Introduction to Computer Programming'
    and current.score = prior.score
    and current.updated_at = prior.updated_at), '1');

select t7.as_user('aaaaaaaa-0000-0000-0000-000000000071');
select t7.eq('reactivation immediately restores A own fifteen-mark row in totals and marks',
  (select (j->>'submittedCourses') || ':' || (j->>'requiredCourses') || ':' ||
          (j->>'total') || ':' || (j->>'maximum') || ':' || (j->>'complete') || ':' ||
          jsonb_array_length(j->'marks')::text || ':' ||
          jsonb_array_length(j->'courses')::text
   from (select public.get_my_assessment_result('CT1') as j) as result),
  '5:5:95:175:true:5:5');
select t7.eq('restored result marks and config both expose reactivated course with max 45',
  (select (select sum((mark->>'score')::numeric)::text
           from jsonb_array_elements(j->'marks') as own_entries(mark)
           where mark->>'course' = 'Introduction to Computer Programming') || ':' ||
          (select sum((config->>'max')::numeric)::text
           from jsonb_array_elements(j->'courses') as config_entries(config)
           where config->>'course' = 'Introduction to Computer Programming')
   from (select public.get_my_assessment_result('CT1') as j) as result), '15:45');

reset role;
select t7.as_user('dddddddd-0000-0000-0000-000000000073');
select t7.eq('reactivation makes D incomplete again without deleting its four raw rows',
  (select (j->>'submittedCourses') || ':' || (j->>'requiredCourses') || ':' ||
          (j->>'total') || ':' || (j->>'complete') || ':' || coalesce(j->>'rank', '<null>')
   from (select public.get_my_assessment_result('CT1') as j) as result),
  '4:5:80:false:<null>');
select t7.eq('class returns to only original complete A and B after reactivation',
  (select (j->>'studentCount') || ':' || (j->>'classAverage')
   from (select public.get_my_assessment_result('CT1') as j) as result), '2:82.50');

reset role;
select t7.as_user('cccccccc-0000-0000-0000-000000000071');
select t7.eq('CR editor config remains privacy-safe after reactivation',
  (select count(*)::text || ':' ||
          count(*) filter (where item->>'is_active' = 'true')::text || ':' ||
          bool_and((select count(*) from jsonb_object_keys(item)) = 5
                   and not item ? 'user_id' and not item ? 'updated_by')::text
   from (select public.get_assessment_config('CT1') as config) as result,
        lateral jsonb_array_elements(config) as entries(item)), '5:5:true');

-- ================================================================ function hardening and cleanup
reset role;
select t7.eq('both editor RPCs are security definer with an empty search_path',
  (select (bool_and(prosecdef) and bool_and(coalesce(proconfig::text, '') like '%search_path=%'))::text
   from pg_proc
   where pronamespace = 'public'::regnamespace
     and oid in ('public.get_assessment_config(text)'::regprocedure,
                 'public.update_assessment_courses(text,jsonb)'::regprocedure)), 'true');
select t7.eq('config reader is stable and never needs a data mutation',
  (select provolatile::text from pg_proc
   where oid = 'public.get_assessment_config(text)'::regprocedure), 's');
select t7.eq('anonymous role has no execute grants on either editor RPC',
  (has_function_privilege('anon', 'public.get_assessment_config(text)', 'EXECUTE') or
   has_function_privilege('anon', 'public.update_assessment_courses(text,jsonb)', 'EXECUTE'))::text,
  'false');
select t7.eq('authenticated role can reach RPC authorization checks',
  (has_function_privilege('authenticated', 'public.get_assessment_config(text)', 'EXECUTE') and
   has_function_privilege('authenticated', 'public.update_assessment_courses(text,jsonb)', 'EXECUTE'))::text,
  'true');

select t7.eq('complete test leaves eleven physical course rows and fourteen raw CT1 rows',
  (select (select count(*) from public.assessment_courses)::text || ':' ||
          (select count(*) from public.assessment_marks where assessment = 'CT1')::text),
  '11:14');
delete from auth.users where id = 'cccccccc-0000-0000-0000-000000000071';
select t7.eq('deleting CR preserves configs and clears the window audit creator',
  (select count(*)::text || ':' || (updated_by is null)::text
   from public.assessment_windows where assessment = 'CT1'
   group by updated_by), '1:true');

select pg_catalog.set_config('request.jwt.claim.sub', '', true);
do $$ begin raise notice 'ALL EDITABLE ASSESSMENT COURSE TESTS PASSED'; end $$;
rollback;
