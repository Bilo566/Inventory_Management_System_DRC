-- Daily reminders and the email queue
-- In-app notices need nothing else, email waits for app_settings.functions_url and the Resend key

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- Due tomorrow, then overdue on day 1 and every 7 days after
create function private.queue_reminders() returns int
language plpgsql security definer set search_path = '' as $$
declare
  tz text := (select club_timezone from public.app_settings);
  today date := private.club_today();
  n int := 0;
  added int;
begin
  insert into public.notifications (user_id, kind, title, body, link, dedupe_key, email_status)
  select b.borrower_id, 'due_tomorrow', 'Return due tomorrow',
    'Please return ' || (b.quantity - b.returned_quantity) || ' × ' || c.name || ' to ' || c.location || ' by tomorrow.',
    '/items/' || c.code, 'due:' || b.id || ':' || today, 'queued'
  from public.borrows b join public.components c on c.id = b.component_id
  join public.profiles p on p.id = b.borrower_id
  where b.status = 'borrowed' and p.is_active and (b.due_at at time zone tz)::date = today + 1
  on conflict (dedupe_key) do nothing;
  get diagnostics added = row_count;
  n := n + added;

  insert into public.notifications (user_id, kind, title, body, link, dedupe_key, email_status)
  select b.borrower_id, 'overdue', 'Return overdue',
    (b.quantity - b.returned_quantity) || ' × ' || c.name || ' was due on '
      || to_char((b.due_at at time zone tz)::date, 'FMDD Mon') || '. Please bring it back to ' || c.location || '.',
    '/items/' || c.code, 'overdue:' || b.id || ':' || today, 'queued'
  from public.borrows b join public.components c on c.id = b.component_id
  join public.profiles p on p.id = b.borrower_id
  where b.status = 'borrowed' and p.is_active
    and today > (b.due_at at time zone tz)::date
    and (today - (b.due_at at time zone tz)::date - 1) % 7 = 0
  on conflict (dedupe_key) do nothing;
  get diagnostics added = row_count;
  return n + added;
end $$;

-- Pokes the Edge Function when there's mail waiting and someone set the URL
create function private.dispatch_emails() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  url text := (select functions_url from public.app_settings);
begin
  if url is null or btrim(url) = '' then return false; end if;
  if not exists (select 1 from public.notifications where email_status = 'queued') then return false; end if;
  perform net.http_post(
    url := rtrim(url, '/') || '/send-notifications',
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb);
  return true;
end $$;

create function private.run_daily_reminders() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.queue_reminders();
  perform private.dispatch_emails();
end $$;

-- The Edge Function's side, service role only

-- Hands out a batch and marks it sending, a stuck batch is retried after an hour
create function public.claim_email_batch(p_limit int default 50) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  claimed jsonb;
begin
  update public.notifications set email_status = 'queued'
  where email_status = 'sending' and email_claimed_at < now() - interval '1 hour';

  with batch as (
    select n.id from public.notifications n
    where n.email_status = 'queued'
    order by n.created_at
    limit least(greatest(p_limit, 1), 100)
    for update skip locked
  ), marked as (
    update public.notifications n set email_status = 'sending', email_claimed_at = now()
    from batch where n.id = batch.id
    returning n.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id, 'email', p.email, 'name', p.full_name, 'active', p.is_active,
    'title', m.title, 'body', m.body, 'link', m.link, 'kind', m.kind)), '[]'::jsonb)
  into claimed
  from marked m join public.profiles p on p.id = m.user_id;
  return jsonb_build_object('appUrl', (select app_url from public.app_settings), 'items', claimed);
end $$;

create function public.finish_email(p_id uuid, p_status text, p_error text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_status not in ('sent', 'skipped', 'failed') then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  update public.notifications set email_status = p_status, email_error = left(p_error, 500),
    emailed_at = case when p_status = 'sent' then now() end
  where id = p_id and email_status = 'sending';
end $$;

revoke execute on function public.claim_email_batch(int), public.finish_email(uuid, text, text) from public, anon, authenticated;
grant execute on function public.claim_email_batch(int), public.finish_email(uuid, text, text) to service_role;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.has_role(text) to anon, authenticated, service_role;

-- Free projects pause after a quiet week, Deployment's weekly ping calls this
create function public.ping() returns text
language sql stable security definer set search_path = '' as $$
  select 'ok:' || (select count(*) from public.app_settings) $$;
revoke execute on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;

-- 06:00 UTC is 09:00 in Riyadh, the club has no daylight saving
select cron.schedule('drc-daily-reminders', '0 6 * * *', 'select private.run_daily_reminders()');
-- Approval emails shouldn't wait for the morning run
select cron.schedule('drc-send-emails', '*/10 * * * *', 'select private.dispatch_emails()');
