-- Borrowing counted parts and devices
begin;
select no_plan();

select set_config('t.m1', tests.create_user('b-m1@test.local', 'Member One')::text, true);
select set_config('t.m2', tests.create_user('b-m2@test.local', 'Member Two')::text, true);
select set_config('t.item', tests.make_item('Borrow test part', 5), true);

-- Happy path
select is(
  tests.json_as(current_setting('t.m1')::uuid,
    format('public.borrow_item(%L, 2, %L)', current_setting('t.item'), tests.day(3))) ->> 'status',
  'borrowed', 'a member borrows 2');
select is(tests.available(current_setting('t.item')), 3, 'available drops by 2');
select is(tests.total(current_setting('t.item')), 5, 'total stays the same');
select is(
  (select to_char(due_at at time zone 'Asia/Riyadh', 'HH24:MI') from public.borrows
   where borrower_id = current_setting('t.m1')::uuid),
  '17:00', 'due time is 17:00 Riyadh time');
select is((select count(*) from public.stock_movements m join public.components c on c.id = m.component_id
           where c.code = current_setting('t.item') and m.kind = 'borrow' and m.delta_available = -2), 1::bigint,
  'the borrow lands in the ledger');

-- Refusals
select is(tests.try_as(current_setting('t.m1')::uuid,
  format('select public.borrow_item(%L, 1, %L)', current_setting('t.item'), tests.day(3))),
  'already_borrowing', 'one open loan per member per item');
select is(tests.try_as(current_setting('t.m2')::uuid,
  format('select public.borrow_item(%L, 4, %L)', current_setting('t.item'), tests.day(3))),
  'insufficient_stock', 'cannot borrow more than available');
select is(tests.try_as(current_setting('t.m2')::uuid,
  format('select public.borrow_item(%L, 0, %L)', current_setting('t.item'), tests.day(3))),
  'invalid_quantity', 'zero is refused');
select is(tests.try_as(current_setting('t.m2')::uuid,
  format('select public.borrow_item(%L, -1, %L)', current_setting('t.item'), tests.day(3))),
  'invalid_quantity', 'negative is refused');
select is(tests.try_as(current_setting('t.m2')::uuid,
  format('select public.borrow_item(%L, 1, %L)', current_setting('t.item'), tests.day(-1))),
  'due_date_past', 'a past return date is refused');
select is(tests.try_as(current_setting('t.m2')::uuid,
  format('select public.borrow_item(%L, 1, null)', current_setting('t.item'))),
  'due_date_past', 'a missing return date is refused');
select is(tests.try_as(current_setting('t.m2')::uuid,
  format('select public.borrow_item(%L, 1, %L)', 'C-999', tests.day(3))),
  'not_found', 'unknown items are refused');

-- Borrowing the last ones leaves zero, never negative
select is(
  tests.json_as(current_setting('t.m2')::uuid,
    format('public.borrow_item(%L, 3, %L)', current_setting('t.item'), tests.day(0))) ->> 'quantity',
  '3', 'a member borrows the last 3, due today');
select is(tests.available(current_setting('t.item')), 0, 'available is zero, not negative');

-- Same request ID twice only borrows once
select set_config('t.item2', tests.make_item('Retry part', 4), true);
select set_config('t.rid', gen_random_uuid()::text, true);
select is(
  tests.json_as(current_setting('t.m1')::uuid,
    format('public.borrow_item(%L, 1, %L, %L)', current_setting('t.item2'), tests.day(2), current_setting('t.rid'))) ->> 'id',
  tests.json_as(current_setting('t.m1')::uuid,
    format('public.borrow_item(%L, 1, %L, %L)', current_setting('t.item2'), tests.day(2), current_setting('t.rid'))) ->> 'id',
  'a retried request returns the same loan');
select is(tests.available(current_setting('t.item2')), 3, 'and only took stock once');
select is(tests.try_as(current_setting('t.m2')::uuid,
  format('select public.borrow_item(%L, 1, %L, %L)', current_setting('t.item2'), tests.day(2), current_setting('t.rid'))),
  'duplicate', 'someone else cannot reuse a request ID');

-- Devices hand out one specific unit, first tag first
select set_config('t.dev', tests.make_item('Test camera', 0, false, 'unit'), true);
select tests.add_unit(current_setting('t.dev'), 'TCAM-02');
select tests.add_unit(current_setting('t.dev'), 'TCAM-01');
select is(tests.total(current_setting('t.dev')), 2, 'device total follows its units');
select is(tests.try_as(current_setting('t.m1')::uuid,
  format('select public.borrow_item(%L, 2, %L)', current_setting('t.dev'), tests.day(2))),
  'invalid_quantity', 'a device loan is exactly one unit');
select is(
  tests.json_as(current_setting('t.m1')::uuid,
    format('public.borrow_item(%L, 1, %L)', current_setting('t.dev'), tests.day(2))) ->> 'assetTag',
  'TCAM-01', 'the first free unit by tag gets assigned');
select is(tests.available(current_setting('t.dev')), 1, 'one unit left');

-- What members can see about other people's loans
select is(
  (tests.json_as(current_setting('t.m2')::uuid, format('public.get_item(%L)', current_setting('t.item'))) -> 'item' ->> 'onLoan'),
  '5', 'members see how many are out');
select ok(
  not (tests.json_as(current_setting('t.m2')::uuid, format('public.get_item(%L)', current_setting('t.item'))) -> 'activeLoans' -> 0 ? 'borrowerName'),
  'but not who has them');
select is(
  (tests.json_as(current_setting('t.m2')::uuid, format('public.get_item(%L)', current_setting('t.item'))) -> 'myLoan' ->> 'quantity'),
  '3', 'get_item includes the caller''s own loan');

select is(tests.broken_items(), 0::bigint, 'the stock rule holds for every item');

select * from finish();
rollback;
