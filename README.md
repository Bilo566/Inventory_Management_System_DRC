# DRC Inventory Organizer

A web-based inventory organizer for the **Drones & Robotics Club (DRC)**. It is intended to track electronics components, borrowing and returns, and 3D-printer filament spools and usage.

> **Status:** The Supabase backend (database, sign-in, security rules, stock logic, reminders) is built and tested. The screens still use sample data until they're switched over to `src/services`.

## Project workstreams

The project is organized into five team groups:

| Group | Responsibility | Brief |
|---|---|---|
| UI/UX | User research, workflows, wireframes, visual design, accessibility | [UI/UX](docs/workstreams/ui-ux.md) |
| Frontend | React/TypeScript pages, components, forms, client-side integration | [Frontend](docs/workstreams/frontend.md) |
| Backend | Supabase, PostgreSQL schema, authentication, RLS, secure operations | [Backend](docs/workstreams/backend.md) |
| Deployment | GitHub collaboration, CI, Vercel, environments, releases | [Deployment](docs/workstreams/deployment.md) |
| Inventory logic | Stock rules, borrowing/returns, spool balances, audit requirements | [Inventory logic](docs/workstreams/inventory-logic.md) |

Read [the workstream overview](docs/WORKSTREAMS.md) for shared agreements and group deliverables.

## Tech stack
- React + TypeScript + Vite
- Supabase / PostgreSQL (planned backend)
- GitHub for collaboration
- Vercel (planned hosting)

## Repository layout
```
src/                    React application
  types/                Shared TypeScript domain types
  services/             Typed calls to the backend, one file per area
  lib/supabase.ts       The Supabase client
supabase/
  migrations/           The database, applied in order
  seed.sql              Local sample data and test accounts
  tests/                Database tests (pgTAP)
  functions/            Edge Function that sends reminder emails
docs/
  WORKSTREAMS.md        Group responsibilities and coordination
  workstreams/          One brief per team group
  LOCAL_SETUP.md        Run everything on your computer
  backend/              API reference, data model, email setup
.env.example            Public frontend environment variable template
```

## Run locally
Requirements: Node.js 20+, npm, Git, and Docker Desktop for the local database.

```bash
npm install
npx supabase start   # local database, sign-in, storage and email inbox
npm run dev
```

Full steps, test accounts and troubleshooting: [docs/LOCAL_SETUP.md](docs/LOCAL_SETUP.md).

Useful checks: `npm run typecheck`, `npm run build`, `npm run db:test`.

## Important limitations
- The seed is illustrative sample data, not the club's actual stock.
- Categories, minimum stock levels and the low-filament line are placeholders until Inventory Logic confirms them.
- Reminder emails need the hosted setup in [docs/backend/ENABLE_REMINDERS.md](docs/backend/ENABLE_REMINDERS.md). In-app notifications work without it.
- Do not store real inventory or member data in this prototype.
- Never commit secrets or put a Supabase service-role key in frontend code.

## Team workflow
1. Pick tasks from your workstream brief and create GitHub issues.
2. Agree on data fields and business rules with the other groups before implementation.
3. Work in feature branches and open pull requests.
4. Run typecheck/build and test the changed workflow.
5. Ask another teammate to review before merging.
