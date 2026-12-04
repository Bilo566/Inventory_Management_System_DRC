-- The browser can only reach the API functions, and only the right ones per role
begin;
select no_plan();

-- RLS is on for every table
select is(
  (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity), 0::bigint,
  'every public table has RLS on');

-- No direct table access for the API roles
select is(
  (select count(*) from information_schema.role_table_grants
   where table_schema = 'public' and grantee in ('anon', 'authenticated')), 0::bigint,
  'anon and authenticated have no table grants');

-- Signed-out visitors can only run the keep-alive ping
select is(
  (select array_agg(p.proname::text) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')), array['ping'],
  'anon can execute nothing but ping');
select is(tests.try_as(null, 'select public.ping()'), 'ok', 'the keep-alive ping works signed out');

-- Private helpers are off limits except the one policies need
select is(
  (select array_agg(p.proname::text) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and has_function_privilege('authenticated', p.oid, 'execute')),
  array['has_role'],
  'authenticated can only call private.has_role');

select ok(not has_function_privilege('authenticated', 'public.claim_email_batch(int)', 'execute'),
  'members cannot pull the email queue');
select ok(has_function_privilege('service_role', 'public.claim_email_batch(int)', 'execute'),
  'the service role can pull the email queue');

-- Every API function is security definer with a pinned search path
select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prokind = 'f'
     and (not p.prosecdef or not coalesce(p.proconfig, '{}') @> array['search_path=""'])), 0::bigint,
  'every public function is security definer with an empty search path');

-- Direct table reads fail even for a signed-in member
select set_config('test.member', tests.create_user('sec-member@test.local', 'Sec Member')::text, true);
select is(tests.try_as(current_setting('test.member')::uuid, 'select * from public.borrows'),
  'permission denied for table borrows', 'members cannot read tables directly');
select is(tests.try_as(current_setting('test.member')::uuid, 'update public.profiles set role = ''admin'''),
  'permission denied for table profiles', 'members cannot promote themselves');
select is(tests.try_as(null, 'select public.list_items()'),
  'permission denied for function list_items', 'signed-out visitors cannot list items');

-- Role gates on the API
select is(tests.try_as(current_setting('test.member')::uuid, 'select public.list_requests()'),
  'forbidden', 'members cannot see the approval queue');
select is(tests.try_as(current_setting('test.member')::uuid, 'select public.list_members()'),
  'forbidden', 'members cannot list members');
select is(tests.try_as(current_setting('test.member')::uuid, 'select public.set_role(auth.uid(), ''admin'')'),
  'forbidden', 'members cannot change roles');

select set_config('test.manager', tests.create_user('sec-manager@test.local', 'Sec Manager', 'manager')::text, true);
select is(tests.try_as(current_setting('test.manager')::uuid, 'select public.list_requests()'),
  'ok', 'managers can see the approval queue');
select is(tests.try_as(current_setting('test.manager')::uuid, 'select public.list_audit_log()'),
  'forbidden', 'managers cannot read the audit log');
select is(tests.try_as(current_setting('test.manager')::uuid, 'select public.set_active(auth.uid(), false)'),
  'forbidden', 'managers cannot switch accounts off');

-- Switched-off accounts get refused but can still see who they are
update public.profiles set is_active = false where id = current_setting('test.member')::uuid;
select is(tests.try_as(current_setting('test.member')::uuid, 'select public.list_items()'),
  'account_inactive', 'switched-off members are refused');
select is(tests.try_as(current_setting('test.member')::uuid, 'select public.get_me()'),
  'ok', 'switched-off members can still load their profile');

-- Sign-up makes a member profile with the form's name
select is((select role || ':' || full_name from public.profiles where email = 'sec-manager@test.local'),
  'manager:Sec Manager', 'sign-up creates a profile with the given name');
select set_config('test.fresh', tests.create_user('fresh@test.local', 'Fresh')::text, true);
select is((select role from public.profiles where id = current_setting('test.fresh')::uuid),
  'member', 'new accounts start as members');

select * from finish();
rollback;
