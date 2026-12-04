# API reference

Screens call the TypeScript services in `src/services` (`import { borrow } from "../services"`). Each service calls one Postgres function through `supabase.rpc`. The functions check who's calling, enforce every rule, and return JSON shaped like the types in `src/types/inventory.ts`.

- Item and spool **ids are their codes** (`C-001`, `D-002`, `S-003`), so URLs stay readable.
- Loan, report, unit and user ids are UUIDs.
- Dates you send are `YYYY-MM-DD`. Timestamps you get back are ISO strings.

## Errors

Every service throws an `AppError`. `err.message` is a sentence the screen can show as is, and `err.code` is one of the codes below. Some carry numbers in `err.detail`.

| Code | Message shown | `detail` |
| --- | --- | --- |
| `not_signed_in` | Please sign in again. | |
| `account_inactive` | Your account is turned off. Ask a club admin to turn it back on. | |
| `forbidden` | You don't have permission to do that. | |
| `not_found` | That no longer exists. Refresh the page and try again. | |
| `invalid_input` | Check the … field. | `field` |
| `invalid_quantity` | Enter a whole number of at least 1. | |
| `insufficient_stock` | Only N are available now. | `available` |
| `already_borrowing` | You already have this item out or requested. | |
| `due_date_past` | The return date can't be in the past. | |
| `exceeds_outstanding` | You only have N of these out. | `outstanding` |
| `note_required` | Tell the committee what happened. | |
| `exceeds_remaining` | Only N g left on this spool. | `remaining` |
| `wrong_status` | This was already handled. Refresh the page to see the latest. | |
| `self_approval` | Someone else has to approve your own request. | |
| `last_admin` | The club needs at least one admin. | |
| `has_history` | This has borrow history, so archive it instead. | |
| `has_open_loans` | Close its open loans and requests first. | |
| `in_use` | Move or archive the items in this category first. | |
| `duplicate` | That name or tag is already used. | |
| `wrong_tracking` | That doesn't apply to this kind of item. | |
| `invalid_resolution` | That outcome doesn't fit this report. | |
| `invalid_credentials`, `email_not_confirmed`, `user_already_exists`, `weak_password`, `rate_limited` | Sign-in and sign-up messages | |
| `network`, `unknown` | Connection and fallback messages | |

## Request IDs

Every call that changes stock takes an optional request ID. A dialog should make one with `newRequestId()` when it opens and pass it on every attempt. A double click or a retry then returns the first result instead of borrowing twice. Services make a fresh one when none is given.

## Session (any signed-in user)

| Service | RPC | Returns | Notes |
| --- | --- | --- | --- |
| `signIn(email, password)` | Supabase Auth | Session | |
| `signUp({ name, email, password })` | Supabase Auth | `{ needsConfirmation }` | The name becomes the profile name |
| `sendPasswordReset(email)` | Supabase Auth | | The link opens `/reset-password` |
| `updatePassword(password)` | Supabase Auth | | Used on `/reset-password` |
| `signOut()`, `getSession()`, `onAuthChange(cb)` | Supabase Auth | | |
| `getCurrentMember()` | `get_me` | `Member` | Works for switched-off accounts so the app can explain |
| `updateMyName(name)` | `update_my_profile` | `Member` | |

## Members

| Service | RPC | Returns | Errors |
| --- | --- | --- | --- |
| `listItems()` | `list_items` | `ComponentItem[]` with `onLoan`, `nextDueAt`, `imageUrl` | |
| `getItem(code)` | `get_item` | `{ item, myLoan, myRequest, activeLoans }`, no names in `activeLoans` | `not_found` |
| `listCategories()` | `list_categories` | `Category[]` with `itemCount` | |
| `borrow(item, { quantity, dueDate, requestId })` | `borrow_item` | `BorrowRecord`, `borrowed` or `pending` | `insufficient_stock`, `already_borrowing`, `due_date_past`, `invalid_quantity` |
| `cancelRequest(borrowId)` | `cancel_request` | `BorrowRecord` | `wrong_status` |
| `giveBack({ borrowId, quantity, condition, note })` | `return_item` | `{ loan, reportId }` | `exceeds_outstanding`, `note_required`, `wrong_status` |
| `listMyLoans()` | `list_my_loans` | `BorrowRecord[]`, open first | |
| `fileReport({ componentId, kind, description, quantity, borrowId, assetTag, photo })` | `file_report` | `Report` | `note_required`, `forbidden` (photo path) |
| `listMyReports()` | `list_my_reports` | `Report[]` | |
| `listSpools()` / `getSpool(code)` | `list_spools` / `get_spool` | `FilamentSpool[]` / `{ spool, history }` | |
| `logUsage(code, grams, project)` | `log_filament_usage` | `FilamentSpool` | `exceeds_remaining`, `invalid_quantity` |
| `listNotifications()` | `list_notifications` | `{ unread, items }` | |
| `markNotificationsRead(ids?)` | `mark_notifications_read` | `{ marked }` | Leave ids out for all |

Quantities on a loan: while it's out, `quantity` is how many the member still has (what the return dialog needs). `requestedQuantity`, `returnedQuantity` and `lostQuantity` give the full picture.

## Managers (and admins)

| Service | RPC | Returns | Errors |
| --- | --- | --- | --- |
| `listRequests()` | `list_requests` | `BorrowRecord[]` with names and `available`, oldest first | |
| `approve(id, { dueDate? })` | `approve_request` | `BorrowRecord` | `self_approval`, `insufficient_stock`, `due_date_past`, `wrong_status` |
| `reject(id, note?)` | `reject_request` | `BorrowRecord` | `wrong_status` |
| `listLoans(filter)` | `list_loans` | `BorrowRecord[]` with names. Filter: `active`, `overdue`, `closed`, `all` | |
| `extendLoan(id, dueDate)` | `extend_loan` | `BorrowRecord` | `due_date_past`, `wrong_status` |
| `markLost(id, note?)` | `mark_loan_lost` | `BorrowRecord` | `wrong_status` |
| `listReports(status)` | `list_reports` | `Report[]`. Status: `open`, `resolved`, `all` | |
| `resolveReport(id, resolution, note?)` | `resolve_report` | `Report` | `invalid_resolution`, `insufficient_stock`, `wrong_status` |
| `recordCount(code, counted, note?)` | `record_stock_count` | `StockCount` + `item` | `wrong_tracking` |
| `adjustStock(code, delta, reason)` | `adjust_stock` | `ComponentItem` | `note_required`, `insufficient_stock`, `wrong_tracking` |
| `listStockCounts(code?)` / `listMovements(code?)` | `list_stock_counts` / `list_movements` | History, newest first | |
| `dashboardStats(days)` | `dashboard_stats` | `DashboardStats` | |
| `saveItem(input)` | `save_item` | `ComponentItem` | `invalid_input` |
| `uploadItemImage(file)` | Storage | Path for `saveItem({ imagePath })` | JPG, PNG or WebP, 2 MB max |
| `archiveItem(code, archived)` | `archive_item` | `ComponentItem` | `has_open_loans` |
| `listUnits(code)` / `saveUnit(input)` / `setUnitStatus(id, status)` | `list_units` / `save_unit` / `set_unit_status` | `DeviceUnit` | `duplicate`, `wrong_tracking`, `wrong_status` |
| `saveSpool(input)` / `archiveSpool(code)` | `save_spool` / `archive_spool` | `FilamentSpool` | `invalid_input` |
| `correctWeight(code, grossGrams, reason)` | `correct_spool_weight` | `FilamentSpool` | `note_required` |
| `saveCategory(input)` / `archiveCategory(id)` | `save_category` / `archive_category` | `Category` | `duplicate`, `in_use` |

Resolving a report: held stock (a damaged return of counted parts) must be `restored` or `written_off`. A shelf report can be `written_off` or `no_action`. `repair` is for devices only.

## Admins

| Service | RPC | Returns | Errors |
| --- | --- | --- | --- |
| `listMembers()` | `list_members` | `Member[]` with `openLoans` | |
| `setRole(userId, role)` | `set_role` | `Member` | `last_admin` |
| `setActive(userId, active)` | `set_active` | `Member` | `last_admin` |
| `listAuditLog(limit, before?)` | `list_audit_log` | `AuditEntry[]`, newest first | |
| `deleteItem(code)` | `delete_item` | `{ deleted }` | `has_history` |

## Not for the browser

`claim_email_batch` and `finish_email` are callable only with the service key, by the `send-notifications` Edge Function. `ping` is the only function signed-out visitors can call, for the keep-alive job.

## Adding a new function

1. Write it in a new migration file (`npx supabase migration new <name>`), never by editing an old one.
2. Make it `security definer` with `set search_path = ''`, and start with `private.me()` or `private.require_role('manager')`. The test suite fails any public function that skips the first two.
3. Grant it: `grant execute on function public.<name>(<arg types>) to authenticated;`. New functions get no grants by default.
4. Raise errors with `perform private.fail('<code>', <json detail>)` and add the code to `src/services/errors.ts`.
5. Run `npm run db:types`, then add a typed wrapper in the right `src/services` file.
6. Add tests in `supabase/tests` and run `npm run db:test`.
