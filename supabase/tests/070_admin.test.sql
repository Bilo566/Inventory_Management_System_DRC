-- Roles, switching accounts off, the last admin, audit, deleting
begin;
select no_plan();

-- Start from a club where these are the only admins
update public.profiles set role = 'member' where role = 'admin';
select set_config('t.admin', tests.create_user('ad-admin@test.local', 'Head Admin', 'admin')::text, true);
select set_config('t.m1', tests.create_user('ad-m1@test.local', 'Promotee')::text, true);

select ok(jsonb_array_length(tests.json_as(current_setting('t.admin')::uuid, 'public.list_members()')) >= 2, 'admins list members');
select is((tests.json_as(current_setting('t.admin')::uuid,
  format('public.set_role(%L, ''manager'')', current_setting('t.m1'))) ->> 'role'), 'manager', 'an admin promotes a member');
select ok(exists (select 1 from public.audit_log where table_name = 'profiles' and row_id = current_setting('t.m1')
  and after ->> 'role' = 'manager' and actor = current_setting('t.admin')::uuid), 'the role change is audited with the admin''s name');

-- The last admin is protected
select is(tests.try_as(current_setting('t.admin')::uuid, format('select public.set_role(%L, ''member'')', current_setting('t.admin'))),
  'last_admin', 'the only admin cannot demote themselves');
select is(tests.try_as(current_setting('t.admin')::uuid, format('select public.set_active(%L, false)', current_setting('t.admin'))),
  'last_admin', 'the only admin cannot switch themselves off');
select is((tests.json_as(current_setting('t.admin')::uuid,
  format('public.set_role(%L, ''admin'')', current_setting('t.m1'))) ->> 'role'), 'admin', 'a second admin is added');
select is((tests.json_as(current_setting('t.admin')::uuid,
  format('public.set_role(%L, ''member'')', current_setting('t.admin'))) ->> 'role'), 'member', 'now the first can step down');

-- Switching an account off
select set_config('t.m2', tests.create_user('ad-m2@test.local', 'Leaver')::text, true);
select is((tests.json_as(current_setting('t.m1')::uuid,
  format('public.set_active(%L, false)', current_setting('t.m2'))) ->> 'isActive'), 'false', 'an admin switches an account off');
select is(tests.try_as(current_setting('t.m2')::uuid,
  format('select public.borrow_item(%L, 1, %L)', tests.make_item('Admin part', 3), tests.day(1))),
  'account_inactive', 'switched-off accounts cannot borrow');

-- Audit log reads
select ok(jsonb_array_length(tests.json_as(current_setting('t.m1')::uuid, 'public.list_audit_log(10)')) >= 1, 'admins read the audit log');

-- Deleting only works with no history
select set_config('t.clean', tests.make_item('Typo item', 1), true);
select is((tests.json_as(current_setting('t.m1')::uuid, format('public.delete_item(%L)', current_setting('t.clean'))) ->> 'deleted'),
  current_setting('t.clean'), 'an item with no history is deleted');
select set_config('t.used', tests.make_item('Used item', 2), true);
select ok(tests.json_as(current_setting('t.admin')::uuid,
  format('public.borrow_item(%L, 1, %L)', current_setting('t.used'), tests.day(1))) is not null, 'someone borrows it');
select is(tests.try_as(current_setting('t.m1')::uuid, format('select public.delete_item(%L)', current_setting('t.used'))),
  'has_history', 'items with loans have to be archived instead');

-- Profile name edits
select is((tests.json_as(current_setting('t.m1')::uuid, 'public.update_my_profile(''  New Name  '')') ->> 'name'),
  'New Name', 'members rename themselves');
select is(tests.try_as(current_setting('t.m1')::uuid, 'select public.update_my_profile('''')'),
  'invalid_input', 'names cannot be blank');

select * from finish();
rollback;
