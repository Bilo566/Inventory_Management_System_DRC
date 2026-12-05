# Frontend workstream

## Mission
Build and maintain the React + TypeScript application and its integration with the backend service layer.

## Current implementation
- `src/App.tsx`: route definitions and route-level data loading
- `src/pages/`: member, authentication and admin screens
- `src/components/`: reusable UI, forms and dialogs
- `src/hooks/queries.ts`: TanStack Query hooks and cache invalidation
- `src/services/`: typed Supabase Auth, RPC and Storage operations
- `src/lib/supabase.ts`: browser Supabase client
- `src/types/inventory.ts`: domain types
- `src/types/database.ts`: generated database types

Pages should use the hooks and service functions rather than query inventory tables directly. The browser calls Supabase RPC functions using the public publishable/anon key. PostgreSQL functions and RLS enforce permissions and inventory rules.

## Deliverables and acceptance
- Responsive catalog, item details, borrow/return flows, filament views and manager/admin tools.
- Reusable form controls, tables, dialogs, loading states and error states.
- Domain types aligned with the database; regenerate database types after migrations.
- Client-side validation for usability, with authoritative validation in PostgreSQL.
- Search handles empty results and case-insensitive matching.
- No privileged keys or secrets bundled into the browser.
- `npm run typecheck` and `npm run build` pass.
- Test sign-in, borrowing/returns, filament usage and role restrictions against a local Supabase stack.

## Local development

```bash
npm ci
npx supabase start
```

Copy `.env.example` to `.env.local`, populate `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the local CLI output, then run `npm run dev`.

See [LOCAL_SETUP.md](../LOCAL_SETUP.md) and [DEPLOYMENT.md](../DEPLOYMENT.md).
