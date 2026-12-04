-- Returns, partial returns, damage holds, reports and their resolutions
begin;
select no_plan();

select set_config('t.m1', tests.create_user('r-m1@test.local', 'Returner')::text, true);
select set_config('t.m2', tests.create_user('r-m2@test.local', 'Other Member')::text, true);
select set_config('t.mgr', tests.create_user('r-mgr@test.local', 'Checker', 'manager')::text, true);
select set_config('t.item', tests.make_item('Return part', 10), true);
select set_config('t.loan', (tests.json_as(current_setting('t.m1')::uuid,
  format('public.borrow_item(%L, 5, %L)', current_setting('t.item'), tests.day(3))) ->> 'id'), true);

-- Only the borrower (or a manager) returns
select is(tests.try_as(current_setting('t.m2')::uuid,
  format('select public.return_item(%L, 1, ''good'')', current_setting('t.loan'))),
  'not_found', 'other members cannot return your loan');
select is(tests.try_as(current_setting('t.m1')::uuid,
  format('select public.return_item(%L, 6, ''good'')', current_setting('t.loan'))),
  'exceeds_outstanding', 'cannot return more than you have');
select is(tests.try_as(current_setting('t.m1')::uuid,
  format('select public.return_item(%L, 1, ''damaged'')', current_setting('t.loan'))),
  'note_required', 'damage needs a note');

-- Partial good return
select is(
  tests.json_as(current_setting('t.m1')::uuid, format('public.return_item(%L, 2, ''good'')', current_setting('t.loan'))) -> 'loan' ->> 'quantity',
  '3', 'after returning 2 of 5, 3 are still out');
select is(tests.available(current_setting('t.item')), 7, 'good returns go back on the shelf');
select is((select status from public.borrows where id = current_setting('t.loan')::uuid), 'borrowed', 'the loan stays open');

-- Damaged return is held, not shelved
select set_config('t.rep', (tests.json_as(current_setting('t.m1')::uuid,
  format('public.return_item(%L, 1, ''damaged'', ''bent pin'')', current_setting('t.loan'))) ->> 'reportId'), true);
select is(tests.available(current_setting('t.item')), 7, 'damaged returns stay off the shelf');
select is((select held_quantity from public.reports where id = current_setting('t.rep')::uuid), 1, 'a report holds the 1 damaged');
select is(tests.broken_items(), 0::bigint, 'the stock rule counts held stock');

-- Finish the loan
select is(
  tests.json_as(current_setting('t.m1')::uuid, format('public.return_item(%L, 2, ''good'')', current_setting('t.loan'))) -> 'loan' ->> 'status',
  'returned', 'returning the rest closes the loan');
select is(tests.try_as(current_setting('t.m1')::uuid,
  format('select public.return_item(%L, 1, ''good'')', current_setting('t.loan'))),
  'wrong_status', 'a closed loan cannot be returned again');

-- Resolving a held report
select is(tests.try_as(current_setting('t.m1')::uuid,
  format('select public.resolve_report(%L, ''restored'')', current_setting('t.rep'))),
  'forbidden', 'members cannot resolve reports');
select is(tests.try_as(current_setting('t.mgr')::uuid,
  format('select public.resolve_report(%L, ''repair'')', current_setting('t.rep'))),
  'invalid_resolution', 'repair is for devices only');
select is(tests.try_as(current_setting('t.mgr')::uuid,
  format('select public.resolve_report(%L, ''no_action'')', current_setting('t.rep'))),
  'invalid_resolution', 'held stock has to land somewhere');
select is(
  tests.json_as(current_setting('t.mgr')::uuid, format('public.resolve_report(%L, ''written_off'', ''bin it'')', current_setting('t.rep'))) ->> 'resolution',
  'written_off', 'a manager writes it off');
select is(tests.total(current_setting('t.item')), 9, 'write-off lowers the total');
select is(tests.available(current_setting('t.item')), 9, 'and everything else is back');
select is(tests.try_as(current_setting('t.mgr')::uuid,
  format('select public.resolve_report(%L, ''restored'')', current_setting('t.rep'))),
  'wrong_status', 'a resolved report stays resolved');

-- Shelf reports don't move stock until resolved
select set_config('t.shelf', (tests.json_as(current_setting('t.m2')::uuid,
  format('public.file_report(%L, ''damaged'', ''two cracked'', 2)', current_setting('t.item'))) ->> 'id'), true);
select is(tests.available(current_setting('t.item')), 9, 'filing a shelf report changes nothing');
select ok(exists (select 1 from public.notifications where user_id = current_setting('t.mgr')::uuid and kind = 'report_new'),
  'managers hear about new reports');
select is(tests.try_as(current_setting('t.m2')::uuid,
  format('select public.file_report(%L, ''damaged'', ''photo'', 1, null, null, ''someone-else/pic.jpg'')', current_setting('t.item'))),
  'forbidden', 'photos must be in your own folder');
select is(tests.try_as(current_setting('t.m2')::uuid,
  format('select public.file_report(%L, ''damaged'', ''  '')', current_setting('t.item'))),
  'note_required', 'reports need a description');
select is(
  tests.json_as(current_setting('t.mgr')::uuid, format('public.resolve_report(%L, ''written_off'')', current_setting('t.shelf'))) ->> 'status',
  'resolved', 'shelf damage written off');
select is(tests.available(current_setting('t.item')) || '/' || tests.total(current_setting('t.item')), '7/7',
  'shelf write-off lowers available and total together');
select is(jsonb_array_length(tests.json_as(current_setting('t.m2')::uuid, 'public.list_my_reports()')), 1,
  'members see their own reports');

-- Devices: damaged return goes to repair, then back
select set_config('t.dev', tests.make_item('Return camera', 0, false, 'unit'), true);
select tests.add_unit(current_setting('t.dev'), 'RCAM-01');
select set_config('t.dloan', (tests.json_as(current_setting('t.m1')::uuid,
  format('public.borrow_item(%L, 1, %L)', current_setting('t.dev'), tests.day(1))) ->> 'id'), true);
select set_config('t.drep', (tests.json_as(current_setting('t.m1')::uuid,
  format('public.return_item(%L, 1, ''missing_parts'', ''no battery'')', current_setting('t.dloan'))) ->> 'reportId'), true);
select is((select status from public.device_units where asset_tag = 'RCAM-01'), 'repair', 'a damaged device waits in repair');
select is(tests.available(current_setting('t.dev')) || '/' || tests.total(current_setting('t.dev')), '0/1', 'repair is out of stock but still owned');
select ok(tests.json_as(current_setting('t.mgr')::uuid, format('public.resolve_report(%L, ''restored'')', current_setting('t.drep'))) is not null,
  'a manager restores the device');
select is((select status from public.device_units where asset_tag = 'RCAM-01'), 'available', 'the device is back');

-- Managers can check items in for a member
select set_config('t.loan2', (tests.json_as(current_setting('t.m2')::uuid,
  format('public.borrow_item(%L, 1, %L)', current_setting('t.item'), tests.day(3))) ->> 'id'), true);
select is(tests.try_as(current_setting('t.mgr')::uuid,
  format('select public.return_item(%L, 1, ''good'')', current_setting('t.loan2'))),
  'ok', 'a manager can return on a member''s behalf');

select is(tests.broken_items(), 0::bigint, 'the stock rule holds for every item');

select * from finish();
rollback;
