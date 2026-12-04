# Local setup

This runs the whole app on your computer: a real Supabase stack in Docker (database, sign-in, file storage, email inbox) plus the Vite dev server. Nothing touches a shared or hosted project.

## What you need

| Tool | Version | Check with |
| --- | --- | --- |
| Docker Desktop | Any recent, **running** | `docker info` |
| Node.js | 20 or newer | `node -v` |
| Git | Any | `git --version` |

The Supabase CLI comes in through `npm install`, so there's nothing else to install.

On Windows, Docker Desktop should use the WSL 2 backend (Settings, then General). The first start downloads a few GB of images.

## First run

```bash
npm install
npx supabase start
```

`supabase start` takes a few minutes the first time. When it finishes it prints a block of URLs and keys. You need two of them:

- **API URL**, normally `http://127.0.0.1:54321`
- **anon key**, which newer CLI versions call the **publishable key**

Create `.env.local` in the project root (it's git-ignored):

```bash
# Windows: copy .env.example .env.local
cp .env.example .env.local
```

Fill it in:

```
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_ANON_KEY=<the anon or publishable key>
```

Start the app:

```bash
npm run dev
```

Open http://localhost:5173.

## Test accounts

The seed creates four accounts. They all use the password `drc-dev-pass`.

| Email | Role | What it's good for |
| --- | --- | --- |
| `sara@drc.test` | Admin | Users and roles, audit log, everything a manager can do |
| `lama@drc.test` | Manager | Approval queue, reports, stock counts, catalog editing |
| `omar@drc.test` | Member | Has an overdue loan |
| `faisal@drc.test` | Member | Has a loan due tomorrow and a pending request |

New sign-ups work too. Their confirmation email lands in Mailpit (below).

## Handy local pages

| Page | URL | Use it for |
| --- | --- | --- |
| The app | http://localhost:5173 | Everything |
| Supabase Studio | http://127.0.0.1:54323 | Browsing tables, running SQL |
| Mailpit | http://127.0.0.1:54324 | Sign-up, password reset and reminder emails |

## Everyday commands

| Command | What it does |
| --- | --- |
| `npm run db:start` | Starts the local stack (same as `npx supabase start`) |
| `npm run db:stop` | Stops it, data is kept |
| `npm run db:reset` | Wipes the local database, reapplies every migration, reloads the seed |
| `npm run db:test` | Runs the database test suite (pgTAP, about 200 checks) |
| `npm run db:types` | Regenerates `src/types/database.ts` after a migration changes |

Run `npm run db:reset` any time the data gets messy. Seed dates move with today, so there's always one overdue loan and one due tomorrow.

## Trying the reminder emails

Reminders run on a schedule inside the database (09:00 Riyadh every day, plus an email flush every 10 minutes). To fire them now, open Studio's SQL editor and run:

```sql
select private.run_daily_reminders();
```

Faisal's loan is due tomorrow, so a reminder for him shows up in Mailpit within a few seconds. If nothing arrives:

1. Check the function is being served by opening http://127.0.0.1:54321/functions/v1/send-notifications. A 404 means it isn't. Run `npx supabase functions serve` in a second terminal and try again.
2. Look at the queue with `select kind, email_status, email_error from notifications order by created_at desc;`.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `Cannot connect to the Docker daemon` | Start Docker Desktop and wait until it says it's running |
| A port is already in use | `npx supabase stop --all`, or close whatever uses ports 54321 to 54324 |
| The app shows "Missing VITE_SUPABASE_URL" | `.env.local` is missing or the dev server was started before it existed. Restart `npm run dev` |
| Sign-in says the email isn't confirmed | Open Mailpit and click the confirmation link |
| `supabase start` complains about `config.toml` | Send the exact message to the backend owner. The CLI version may have renamed a setting |
