# DRC Inventory Organizer

A web-based inventory management application for the **Drones & Robotics Club (DRC)**. It manages electronics components, storage locations, quantities, borrowing and returns, 3D-printer filament spools, member accounts, reports and notifications.

## Current architecture

- **Frontend:** React 18, TypeScript, Vite, React Router and TanStack Query
- **Backend:** Supabase Auth, PostgreSQL, Row Level Security, Storage and Edge Functions
- **Data access:** typed functions in `src/services/`; screens use the service/query layer
- **Hosting target:** Vercel for the Vite frontend and Supabase for the backend

The repository contains the frontend, typed Supabase service layer, database migrations, generated database types, seed data and pgTAP tests. A hosted deployment still needs a Supabase project, Vercel environment variables, Auth URL settings and database migrations applied.

## Main features

- Browse components by category and storage location
- View stock and device availability
- Borrow/request, approve, return and report damaged or missing items
- Track filament spools and log grams used
- Manager tools for catalog, loans, stock counts, reports and categories
- Admin tools for member roles, account activation and audit history
- In-app notifications and optional reminder emails

## Run locally

Requirements: Node.js 20+, npm, Git and Docker Desktop.

```bash
npm ci
npx supabase start
```

Copy `.env.example` to `.env.local`, then set the local API URL and publishable/anon key printed by the Supabase CLI:

```env
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_ANON_KEY=<local-publishable-or-anon-key>
```

Start the app:

```bash
npm run dev
```

Open http://localhost:5173. Local test accounts and troubleshooting are documented in [docs/LOCAL_SETUP.md](docs/LOCAL_SETUP.md).

## Checks

```bash
npm run typecheck
npm run build
npm run db:test
```

The database tests require the local Supabase stack. The GitHub Actions workflow checks the frontend typecheck and production build.

## Deploy

Follow [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the complete Vercel + Supabase setup. The short version:

1. Create a hosted Supabase project and apply migrations with the Supabase CLI.
2. Import this GitHub repository into Vercel.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel.
4. Configure Supabase Auth Site URL and redirect URLs for the deployed domain.
5. Smoke-test sign-in, inventory reads, borrow/return and filament usage with test data.

## Security

- Only the Supabase publishable/anon key belongs in browser variables. Never put a service-role or secret key in a `VITE_*` variable.
- PostgreSQL functions and RLS must enforce permissions and inventory rules; frontend route guards are not a security boundary.
- Do not load `supabase/seed.sql` into production; it contains demo users and sample inventory.
- Never commit `.env.local`, credentials or real member/inventory data.

## Team workflow

Use feature branches and pull requests. Wait for CI before merging. Database changes must be new timestamped migrations; do not edit migrations that have already been applied. Keep development/staging and production Supabase projects separate.
