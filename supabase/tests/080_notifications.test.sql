-- Reminders, the email queue and the bell
begin;
select no_plan();

select set_config('t.m1', tests.create_user('n-m1@test.local', 'Reminded')::text, true);
select set_config('t.item', tests.make_item('Reminder part', 5), true);
select set_config('t.due', (tests.json_as(current_setting('t.m1')::uuid,
  format('public.borrow_item(%L, 1, %L)', current_setting('t.item'), tests.day(1))) ->> 'id'), true);
select set_config('t.item2', tests.make_item('Overdue part', 5), true);
select set_config('t.late', (tests.json_as(current_setting('t.m1')::uuid,
  format('public.borrow_item(%L, 1, %L)', current_setting('t.item2'), tests.day(1))) ->> 'id'), true);
-- Make the second one a day late
update public.borrows set due_at = ((tests.day(-1) + time '17:00') at time zone 'Asia/Riyadh')
where id = current_setting('t.late')::uuid;

select ok(private.queue_reminders() >= 2, 'the daily run queues reminders');
select ok(exists (select 1 from public.notifications where user_id = current_setting('t.m1')::uuid
  and kind = 'due_tomorrow' and email_status = 'queued'), 'due tomorrow, with email');
select ok(exists (select 1 from public.notifications where user_id = current_setting('t.m1')::uuid
  and kind = 'overdue' and email_status = 'queued'), 'one day overdue, with email');
select is(private.queue_reminders(), 0, 'running twice the same day adds nothing');

-- Weekly overdue cadence: days 1, 8, 15
update public.borrows set due_at = ((tests.day(-3) + time '17:00') at time zone 'Asia/Riyadh')
where id = current_setting('t.late')::uuid;
delete from public.notifications where kind = 'overdue' and user_id = current_setting('t.m1')::uuid;
select is(private.queue_reminders(), 0, 'day 3 overdue is quiet');
update public.borrows set due_at = ((tests.day(-8) + time '17:00') at time zone 'Asia/Riyadh')
where id = current_setting('t.late')::uuid;
select is(private.queue_reminders(), 1, 'day 8 overdue gets the weekly nudge');

-- The bell
select is((tests.json_as(current_setting('t.m1')::uuid, 'public.list_notifications()') ->> 'unread')::int, 2, 'two unread');
select is((tests.json_as(current_setting('t.m1')::uuid, 'public.mark_notifications_read()') ->> 'marked')::int, 2, 'mark all read');
select is((tests.json_as(current_setting('t.m1')::uuid, 'public.list_notifications()') ->> 'unread')::int, 0, 'nothing unread');

-- Dispatch only fires with a URL
update public.app_settings set functions_url = null;
select is(private.dispatch_emails(), false, 'no URL, no call');
update public.app_settings set functions_url = 'http://example.test/functions/v1';
select is(private.dispatch_emails(), true, 'with a URL and queued mail, the function gets poked');
select is((select url from net.http_request_queue order by id desc limit 1),
  'http://example.test/functions/v1/send-notifications', 'it calls send-notifications');

-- The Edge Function's side
set local role service_role;
select ok(jsonb_array_length(public.claim_email_batch(10) -> 'items') >= 2, 'the sender claims queued mail');
select is(jsonb_array_length(public.claim_email_batch(10) -> 'items'), 0, 'claimed mail is not handed out twice');
select public.finish_email(id, 'sent') from public.notifications where email_status = 'sending';
reset role;
select is((select count(*) from public.notifications where email_status = 'sending'), 0::bigint, 'everything got marked sent');
select ok((select bool_and(emailed_at is not null) from public.notifications where email_status = 'sent'), 'sent mail has a time');

-- Stuck batches come back after an hour
update public.notifications set email_status = 'sending', email_claimed_at = now() - interval '2 hours'
where id = (select id from public.notifications where user_id = current_setting('t.m1')::uuid limit 1);
set local role service_role;
select is(jsonb_array_length(public.claim_email_batch(10) -> 'items'), 1, 'a stuck batch is retried');
reset role;

-- The cron jobs exist
select is((select count(*) from cron.job where jobname in ('drc-daily-reminders', 'drc-send-emails')), 2::bigint, 'both cron jobs are scheduled');
select is((select schedule from cron.job where jobname = 'drc-daily-reminders'), '0 6 * * *', 'daily run at 06:00 UTC (09:00 Riyadh)');

select * from finish();
rollback;
