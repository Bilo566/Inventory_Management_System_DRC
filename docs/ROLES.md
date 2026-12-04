# Roles

Every account has one of three roles: **member**, **manager** or **admin**. Each role can do everything the one before it can. The database checks the role on every call, so hiding a button in the app is never the only thing stopping someone.

## Member

Everyone who signs up starts here. Anyone with the link can make an account for now.

- Browse and search the inventory, and see where each item is kept
- Borrow parts and devices, and return them, reporting anything damaged or missing
- Ask for items that need approval, and cancel the request while it waits
- Report a problem with an item, with an optional photo
- Check filament spools and log how many grams a print used
- See their own loans, requests, history, reports and notifications
- Change their own name

Members see how many of an item are out, but not who has them.

## Manager

The inventory committee. A manager is a member who can also:

- Approve or reject borrow requests, and change the return date when approving
- See every loan, check items back in, extend due dates and mark loans lost
- Decide on damaged returns and problem reports
- Add and edit items, pictures, device units and categories, and archive them
- Adjust stock with a reason, and run stock counts
- Add, weigh and archive filament spools
- See the dashboard

Managers get a notification for every new request and report.

## Admin

A manager who can also:

- Make anyone a member, manager or admin
- Switch accounts off and back on
- Read the audit log of who changed what
- Delete an item for good, but only if it has no history: no loans, reports, counts or stock changes

## Safeguards

- **Nobody approves their own request.** Another manager or admin has to.
- **The club always keeps at least one active admin.** The last admin can't be demoted or switched off.
- **A switched-off account can sign in but can't do anything.** The app tells them to ask an admin. Their open loans stay on the loans list.
- **Archived items and categories are hidden, not deleted.** Their history stays.
- **Every change is in the audit log**, along with who made it.

## Making the first admin

New accounts are always members, and only an admin can promote someone, so the first admin has to be set by hand once the project is deployed.

1. Sign up in the app and confirm the email.
2. In the Supabase dashboard, open **SQL Editor** and run, with your own email:

   ```sql
   update public.profiles set role = 'admin' where email = 'you@example.com';
   ```

3. Sign out and back in. The shield button in the top bar now opens the admin area.

From then on, promote people from **Admin → Users and roles**.

Locally you don't need this: the seed makes `sara@drc.test` an admin. See [LOCAL_SETUP.md](LOCAL_SETUP.md).

## Where it's enforced

- `private.require_role()` in `supabase/migrations/20261203000002_helpers.sql` checks the role at the start of each function
- [backend/API.md](backend/API.md) lists every function under the role that can call it
- `RequireRole` in `src/auth/guards.tsx` hides the admin pages in the app
