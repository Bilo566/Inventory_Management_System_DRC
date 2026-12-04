# Turning on emails in a hosted project

**Owner:** Deployment group.

Everything is already built and tested locally. In-app notifications work the moment the migrations are applied. Emails need the five steps below. Until they're done, queued emails are marked `skipped`, so nothing breaks.

Run the CLI commands from the project root after `npx supabase login`.

## 1. Link the hosted project and apply the migrations

```bash
npx supabase link --project-ref <project-ref>
npx supabase db push
```

`db push` applies `supabase/migrations` only. It never loads `seed.sql`, so the test accounts and sample data stay local.

## 2. Resend account

1. Create a free account at resend.com. The free plan allows 100 emails a day and 3,000 a month.
2. Add and verify the club's sending domain (DNS records Resend lists).
3. Create an API key with sending access.

## 3. Secrets and the Edge Function

```bash
npx supabase secrets set RESEND_API_KEY=re_xxx MAIL_FROM="DRC Inventory <inventory@your-domain>"
npx supabase functions deploy send-notifications --no-verify-jwt
```

The function needs no login on purpose. It can only send mail that the database already queued, and it marks each one done.

## 4. Tell the database where things live

In the Supabase SQL editor:

```sql
update public.app_settings set
  functions_url = 'https://<project-ref>.supabase.co/functions/v1',
  app_url = 'https://<the Vercel domain>';
```

`app_url` is used for the "Open the inventory" link in every email.

## 5. Sign-in emails and links

Supabase's built-in mailer for sign-up and password reset emails is heavily rate limited. Point it at Resend too:

- **Authentication, then Emails, then SMTP settings:** host `smtp.resend.com`, port `465`, username `resend`, password = the Resend API key, sender = the same address as `MAIL_FROM`.
- **Authentication, then URL configuration:** Site URL = the Vercel domain. Add `https://<the Vercel domain>/reset-password` to the redirect URLs.

## 6. Keep the project awake

Free projects pause after about a week with too little activity, and a paused project stops the reminder job. Add a weekly GitHub Actions job that calls the public `ping` function:

```yaml
name: Keep Supabase awake
on:
  schedule:
    - cron: "0 6 * * 1"
  workflow_dispatch:
jobs:
  ping:
    runs-on: ubuntu-latest
    steps:
      - run: |
          curl -fsS -X POST "${{ secrets.SUPABASE_URL }}/rest/v1/rpc/ping" \
            -H "apikey: ${{ secrets.SUPABASE_ANON_KEY }}" -H "Content-Type: application/json" -d '{}'
```

`ping` is the only function signed-out visitors can call. It returns `ok` and reads one row.

## Check it works

```sql
-- both jobs should be listed
select jobname, schedule from cron.job;
-- queue today's reminders and send them now
select private.run_daily_reminders();
-- after a few seconds: sent, skipped or failed, with the reason
select kind, email_status, email_error, emailed_at from public.notifications order by created_at desc limit 10;
```

If emails show `failed`, `email_error` holds Resend's message. A wrong domain or key is the usual cause.
