-- Lost loans, stock counts, adjustments, catalog editing
begin;
select no_plan();

select set_config('t.m1', tests.create_user('s-m1@test.local', 'Loser')::text, true);
select set_config('t.mgr', tests.create_user('s-mgr@test.local', 'Counter', 'manager')::text, true);
select set_config('t.item', tests.make_item('Stock part', 10), true);

-- Lost loans drop the total
select set_config('t.loan', (tests.json_as(current_setting('t.m1')::uuid,
  format('public.borrow_item(%L, 3, %L)', current_setting('t.item'), tests.day(1))) ->> 'id'), true);
select ok(tests.json_as(current_setting('t.m1')::uuid, format('public.return_item(%L, 1, ''good'')', current_setting('t.loan'))) is not null,
  'one comes back');
select is(tests.try_as(current_setting('t.m1')::uuid, format('select public.mark_loan_lost(%L)', current_setting('t.loan'))),
  'forbidden', 'members cannot mark loans lost');
select is(
  tests.json_as(current_setting('t.mgr')::uuid, format('public.mark_loan_lost(%L, ''never came back'')', current_setting('t.loan'))) ->> 'lostQuantity',
  '2', 'the 2 still out get marked lost');
select is(tests.available(current_setting('t.item')) || '/' || tests.total(current_setting('t.item')), '8/8', 'total drops by 2');

-- Extending a loan
select set_config('t.loan2', (tests.json_as(current_setting('t.m1')::uuid,
  format('public.borrow_item(%L, 1, %L)', current_setting('t.item'), tests.day(1))) ->> 'id'), true);
select is(tests.try_as(current_setting('t.mgr')::uuid, format('select public.extend_loan(%L, %L)', current_setting('t.loan2'), tests.day(-1))),
  'due_date_past', 'cannot extend into the past');
select is((tests.json_as(current_setting('t.mgr')::uuid, format('public.extend_loan(%L, %L)', current_setting('t.loan2'), tests.day(9))) ->> 'dueAt')::timestamptz,
  ((tests.day(9) + time '17:00') at time zone 'Asia/Riyadh'), 'a manager extends the due date');
select ok(jsonb_array_length(tests.json_as(current_setting('t.mgr')::uuid, 'public.list_loans(''active'')')) >= 1, 'managers list active loans');
select ok((tests.json_as(current_setting('t.mgr')::uuid, 'public.list_loans(''active'')') -> 0 ? 'borrowerName'), 'with names');

-- Overdue is computed, never stored
update public.borrows set due_at = now() - interval '1 hour' where id = current_setting('t.loan2')::uuid;
select is((tests.json_as(current_setting('t.m1')::uuid, 'public.list_my_loans()') -> 0 ->> 'status'), 'overdue', 'past due shows as overdue');
select is((select status from public.borrows where id = current_setting('t.loan2')::uuid), 'borrowed', 'but the stored status stays borrowed');

-- Stock count finds 2 missing
select is(
  tests.json_as(current_setting('t.mgr')::uuid, format('public.record_stock_count(%L, 5, ''two gone'')', current_setting('t.item'))) ->> 'difference',
  '-2', 'a count of 5 against 7 on the shelf is 2 short');
select is(tests.available(current_setting('t.item')) || '/' || tests.total(current_setting('t.item')), '5/6', 'available and total drop together');
select is(tests.try_as(current_setting('t.mgr')::uuid, format('select public.record_stock_count(%L, -1)', current_setting('t.item'))),
  'invalid_quantity', 'negative counts are refused');

-- Adjustments need a reason and can't go below zero
select is(tests.try_as(current_setting('t.mgr')::uuid, format('select public.adjust_stock(%L, 5, '' '')', current_setting('t.item'))),
  'note_required', 'adjustments need a reason');
select is(tests.try_as(current_setting('t.mgr')::uuid, format('select public.adjust_stock(%L, -6, ''oops'')', current_setting('t.item'))),
  'insufficient_stock', 'cannot adjust below zero');
select is((tests.json_as(current_setting('t.mgr')::uuid, format('public.adjust_stock(%L, 10, ''new order'')', current_setting('t.item'))) ->> 'totalQuantity'),
  '16', 'a purchase raises the total');
select ok(jsonb_array_length(tests.json_as(current_setting('t.mgr')::uuid, format('public.list_movements(%L)', current_setting('t.item')))) >= 5,
  'every change is in the ledger');

-- Creating and editing items
select set_config('t.cat', (select id::text from public.categories order by created_at limit 1), true);
select set_config('t.new', (tests.json_as(current_setting('t.mgr')::uuid,
  format('public.save_item(%L::jsonb)', jsonb_build_object('name', 'New servo', 'categoryId', current_setting('t.cat'),
    'location', 'Drawer Z', 'initialQuantity', 7, 'minimumStock', 2))) ->> 'code'), true);
select matches(current_setting('t.new'), '^C-\d{3,}$', 'new counted items get a C- code');
select is(tests.available(current_setting('t.new')), 7, 'starting quantity is set');
select is((tests.json_as(current_setting('t.mgr')::uuid,
  format('public.save_item(%L::jsonb)', jsonb_build_object('code', current_setting('t.new'), 'name', 'SG90 servo', 'categoryId', current_setting('t.cat'),
    'location', 'Drawer Y', 'minimumStock', 3, 'requiresApproval', true))) ->> 'location'),
  'Drawer Y', 'editing an item works');
select is(tests.available(current_setting('t.new')), 7, 'editing never touches the counts');
select is(tests.try_as(current_setting('t.mgr')::uuid,
  format('select public.save_item(%L::jsonb)', jsonb_build_object('name', '', 'categoryId', current_setting('t.cat'), 'location', 'x'))),
  'invalid_input', 'items need a name');
select is(tests.try_as(current_setting('t.m1')::uuid,
  format('select public.save_item(%L::jsonb)', jsonb_build_object('name', 'Sneaky', 'categoryId', current_setting('t.cat'), 'location', 'x'))),
  'forbidden', 'members cannot add items');

-- Devices and units
select set_config('t.dev', (tests.json_as(current_setting('t.mgr')::uuid,
  format('public.save_item(%L::jsonb)', jsonb_build_object('name', 'Drone controller', 'categoryId', current_setting('t.cat'),
    'location', 'Locker Q', 'tracking', 'unit'))) ->> 'code'), true);
select matches(current_setting('t.dev'), '^D-\d{3,}$', 'new devices get a D- code');
select ok(tests.json_as(current_setting('t.mgr')::uuid,
  format('public.save_unit(%L::jsonb)', jsonb_build_object('componentId', current_setting('t.dev'), 'assetTag', 'ctl-01'))) is not null, 'a unit is added');
select is(tests.try_as(current_setting('t.mgr')::uuid,
  format('select public.save_unit(%L::jsonb)', jsonb_build_object('componentId', current_setting('t.dev'), 'assetTag', 'CTL-01'))),
  'duplicate', 'asset tags are unique, any case');
select is(tests.try_as(current_setting('t.mgr')::uuid,
  format('select public.save_unit(%L::jsonb)', jsonb_build_object('componentId', current_setting('t.item'), 'assetTag', 'X-1'))),
  'wrong_tracking', 'counted items have no units');
select is(tests.try_as(current_setting('t.mgr')::uuid, format('select public.record_stock_count(%L, 1)', current_setting('t.dev'))),
  'wrong_tracking', 'devices are not counted');
select set_config('t.unit', (select id::text from public.device_units where asset_tag = 'CTL-01'), true);
select is((tests.json_as(current_setting('t.mgr')::uuid,
  format('public.set_unit_status(%L, ''retired'')', current_setting('t.unit'))) ->> 'status'),
  'retired', 'a unit gets retired');
select is(tests.total(current_setting('t.dev')), 0, 'retired units leave the total');

-- Archiving
select is(tests.try_as(current_setting('t.mgr')::uuid, format('select public.archive_item(%L)', current_setting('t.item'))),
  'has_open_loans', 'items with open loans cannot be archived');
select ok(tests.json_as(current_setting('t.mgr')::uuid, format('public.archive_item(%L)', current_setting('t.new'))) is not null,
  'an item with no loans is archived');
select is(tests.try_as(current_setting('t.m1')::uuid, format('select public.get_item(%L)', current_setting('t.new'))),
  'not_found', 'members cannot open archived items');
select ok(not exists (select 1 from jsonb_array_elements(tests.json_as(current_setting('t.m1')::uuid, 'public.list_items()')) e
  where e ->> 'code' = current_setting('t.new')), 'archived items drop out of the list');

-- Categories
select ok(tests.json_as(current_setting('t.mgr')::uuid,
  format('public.save_category(%L::jsonb)', jsonb_build_object('name', 'Dup Test Category'))) is not null, 'a manager adds a category');
select is(tests.try_as(current_setting('t.mgr')::uuid,
  format('select public.save_category(%L::jsonb)', jsonb_build_object('name', 'dup test category'))),
  'duplicate', 'category names are unique, any case');
select is(tests.try_as(current_setting('t.mgr')::uuid,
  format('select public.archive_category(%L)', current_setting('t.cat'))),
  'in_use', 'categories with items cannot be archived');

-- Dashboard numbers
select ok((tests.json_as(current_setting('t.mgr')::uuid, 'public.dashboard_stats(30)') ? 'unaccounted'), 'the dashboard loads');
select ok(jsonb_array_length(tests.json_as(current_setting('t.mgr')::uuid, 'public.dashboard_stats(30)') -> 'unaccounted') >= 2,
  'lost loans and count gaps show as unaccounted');

select is(tests.broken_items(), 0::bigint, 'the stock rule holds for every item');

select * from finish();
rollback;
