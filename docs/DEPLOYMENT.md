# Deployment guide: Vercel + Supabase

This repository is a Vite single-page application. Vercel hosts the compiled frontend; Supabase hosts authentication, PostgreSQL, file storage and the optional email Edge Function. The frontend talks to Supabase directly through the typed client in `src/lib/supabase.ts` and the service functions in `src/services/`.

## 1. Create the hosted Supabase project

1. Create a project at [Supabase](https://supabase.com/dashboard).
2. Save the project URL and the **publishable key** (or legacy anon key) from Project Settings → API.
3. Keep the database password and any service-role/secret key private. They are not frontend settings.

## 2. Apply the database migrations

Install Node.js 20+ and Git, clone the repository, then run from its root:

```bash
npm ci
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

Review the migration plan before confirming. This applies the ordered files in `supabase/migrations/`. It does not apply `supabase/seed.sql`; do not seed production with the demo users/data.

If the remote project already has manually-created schema objects, stop and reconcile its migration history before pushing. Do not edit migrations that have already been applied; create a new migration instead.

## 3. Deploy the frontend to Vercel

1. Sign in to [Vercel](https://vercel.com/), choose **Add New → Project**, and import `Bilo566/Inventory_Management_System_DRC`.
2. Keep the framework preset as **Vite**.
3. Set the project root to the repository root. Build command: `npm run build`. Output directory: `dist`.
4. In Project → Settings → Environment Variables, add these for **Production**, **Preview** and **Development** as appropriate:

   | Name | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | Hosted Supabase project URL |
   | `VITE_SUPABASE_ANON_KEY` | Supabase publishable key (or legacy anon key) |

5. Redeploy after adding/changing environment variables.

The `vercel.json` file rewrites application routes to the Vite entry point so URLs such as `/admin/items` and `/reset-password` work when opened directly.

For safe previews, use a separate Supabase staging project and set the Preview variables to that project's URL and key. Do not point untrusted preview branches at production data.

## 4. Configure Supabase Auth URLs

In Supabase Dashboard → Authentication → URL Configuration:

- Set **Site URL** to the production Vercel domain (for example, `https://your-project.vercel.app`).
- Add the production reset route, `https://your-project.vercel.app/reset-password`, to Redirect URLs.
- Add any trusted preview URLs that need sign-in or password recovery.

When using a custom domain, update Site URL and Redirect URLs to that domain too. The frontend's sign-up and password-reset flows build their redirect links from `window.location.origin`.

## 5. Smoke-test the live application

Use a dedicated test account and non-sensitive data. Verify:

- Sign up, email confirmation, sign in, sign out and password reset
- Component/category lists and item detail
- Borrow/request, manager approval, partial return and cancellation
- Filament list, spool detail and usage logging
- Manager/admin route restrictions and database permission checks
- Image upload and private report-photo access
- Browser refresh on nested routes

A successful Vercel build only proves the frontend compiled. It does not prove that the hosted database is migrated, Auth URLs are correct, or storage policies work.

## 6. Optional reminder emails

In-app notifications are database-backed. Email reminders require the Edge Function and Resend configuration. Follow [ENABLE_REMINDERS.md](backend/ENABLE_REMINDERS.md), including the production app URL, function URL, Resend secret and SMTP/Auth configuration.

## 7. Release workflow

For each change:

1. Create a feature branch.
2. Add a new migration for database changes; never rewrite an applied migration.
3. Run `npm run typecheck`, `npm run build` and `npm run db:test` (with local Supabase running).
4. Open a pull request and review the preview deployment.
5. Apply reviewed migrations to staging first, smoke-test, then apply to production.
6. Keep a database backup/restore plan and record the deployed commit.

Do not automatically push migrations to production until the team has agreed on who owns releases and how backups/rollback are handled.
