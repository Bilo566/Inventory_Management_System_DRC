-- Requests for approval items, approve, reject, cancel
begin;
select no_plan();

select set_config('t.m1', tests.create_user('a-m1@test.local', 'Asker One')::text, true);
select set_config('t.m2', tests.create_user('a-m2@test.local', 'Asker Two')::text, true);
select set_config('t.mgr', tests.create_user('a-mgr@test.local', 'Approver', 'manager')::text, true);
select set_config('t.item', tests.make_item('Approval battery', 2, true), true);

-- A request leaves stock alone and pings managers
select set_config('t.req', (tests.json_as(current_setting('t.m1')::uuid,
  format('public.borrow_item(%L, 2, %L)', current_setting('t.item'), tests.day(4))) ->> 'id'), true);
select is((select status from public.borrows where id = current_setting('t.req')::uuid), 'pending', 'approval items start pending');
select is(tests.available(current_setting('t.item')), 2, 'a pending request takes no stock');
select ok(exists (select 1 from public.notifications where user_id = current_setting('t.mgr')::uuid and kind = 'request_new'),
  'managers get told about the request');
select is((select email_status from public.notifications where user_id = current_setting('t.mgr')::uuid and kind = 'request_new'),
  'none', 'manager notices stay in-app');
select is(tests.try_as(current_setting('t.m1')::uuid,
  format('select public.borrow_item(%L, 1, %L)', current_setting('t.item'), tests.day(4))),
  'already_borrowing', 'a pending request counts as the open one');

-- A second request that would overdraw once the first is approved
select set_config('t.req2', (tests.json_as(current_setting('t.m2')::uuid,
  format('public.borrow_item(%L, 1, %L)', current_setting('t.item'), tests.day(4))) ->> 'id'), true);

-- Only managers approve, and never their own request
select is(tests.try_as(current_setting('t.m2')::uuid, format('select public.approve_request(%L)', current_setting('t.req'))),
  'forbidden', 'members cannot approve');
select set_config('t.own', (tests.json_as(current_setting('t.mgr')::uuid,
  format('public.borrow_item(%L, 1, %L)', current_setting('t.item'), tests.day(4))) ->> 'id'), true);
select is(tests.try_as(current_setting('t.mgr')::uuid, format('select public.approve_request(%L)', current_setting('t.own'))),
  'self_approval', 'managers cannot approve their own request');

-- Approve with a new date
select is(
  tests.json_as(current_setting('t.mgr')::uuid,
    format('public.approve_request(%L, %L)', current_setting('t.req'), tests.day(6))) ->> 'status',
  'borrowed', 'a manager approves');
select is(tests.available(current_setting('t.item')), 0, 'approval takes the stock');
select is((select (due_at at time zone 'Asia/Riyadh')::date from public.borrows where id = current_setting('t.req')::uuid),
  tests.day(6), 'the manager''s new date sticks');
select is((select email_status from public.notifications where user_id = current_setting('t.m1')::uuid and kind = 'request_approved'),
  'queued', 'the member''s approval email is queued');
select is(tests.try_as(current_setting('t.mgr')::uuid, format('select public.approve_request(%L)', current_setting('t.req'))),
  'wrong_status', 'approving twice is refused');

-- Not enough left for the second request
select is(tests.try_as(current_setting('t.mgr')::uuid, format('select public.approve_request(%L)', current_setting('t.req2'))),
  'insufficient_stock', 'approval fails when stock ran out');

-- Reject with a reason
select is(
  tests.json_as(current_setting('t.mgr')::uuid,
    format('public.reject_request(%L, %L)', current_setting('t.req2'), 'None left this week')) ->> 'decisionNote',
  'None left this week', 'a manager rejects with a reason');
select ok(exists (select 1 from public.notifications where user_id = current_setting('t.m2')::uuid and kind = 'request_rejected'),
  'the member hears about the rejection');

-- Members withdraw their own request, not someone else's
select is(tests.try_as(current_setting('t.m1')::uuid, format('select public.cancel_request(%L)', current_setting('t.own'))),
  'not_found', 'members cannot cancel other people''s requests');
select is(
  tests.json_as(current_setting('t.mgr')::uuid, format('public.cancel_request(%L)', current_setting('t.own'))) ->> 'status',
  'cancelled', 'the requester can cancel');

-- A stale date gets refused at approval unless the manager picks a new one
select set_config('t.item3', tests.make_item('Approval drone', 3, true), true);
select set_config('t.req3', (tests.json_as(current_setting('t.m2')::uuid,
  format('public.borrow_item(%L, 1, %L)', current_setting('t.item3'), tests.day(2))) ->> 'id'), true);
update public.borrows set due_at = now() - interval '2 days' where id = current_setting('t.req3')::uuid;
select is(tests.try_as(current_setting('t.mgr')::uuid, format('select public.approve_request(%L)', current_setting('t.req3'))),
  'due_date_past', 'approving a request whose date passed is refused');
select is(tests.try_as(current_setting('t.mgr')::uuid,
  format('select public.approve_request(%L, %L)', current_setting('t.req3'), tests.day(5))),
  'ok', 'a new date makes it approvable');

-- Devices get their unit at approval
select set_config('t.dev', tests.make_item('Approval camera', 0, true, 'unit'), true);
select tests.add_unit(current_setting('t.dev'), 'ACAM-01');
select set_config('t.req4', (tests.json_as(current_setting('t.m1')::uuid,
  format('public.borrow_item(%L, 1, %L)', current_setting('t.dev'), tests.day(3))) ->> 'id'), true);
select is((select unit_id from public.borrows where id = current_setting('t.req4')::uuid), null, 'no unit while pending');
select is(
  tests.json_as(current_setting('t.mgr')::uuid, format('public.approve_request(%L)', current_setting('t.req4'))) ->> 'assetTag',
  'ACAM-01', 'approval assigns the unit');

select is(tests.broken_items(), 0::bigint, 'the stock rule holds for every item');

select * from finish();
rollback;
