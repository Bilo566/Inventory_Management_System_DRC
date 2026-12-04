# Data model

Fourteen tables in the `public` schema, defined in `supabase/migrations`. The browser never touches them directly: every read and write goes through the RPC functions listed in [API.md](API.md). RLS is on for every table as a backstop.

## Relationships

```mermaid
erDiagram
  profiles ||--o{ borrows : "borrows"
  profiles ||--o{ reports : "files"
  profiles ||--o{ notifications : "receives"
  categories ||--o{ components : "groups"
  components ||--o{ device_units : "has (devices only)"
  components ||--o{ borrows : "lent in"
  components ||--o{ reports : "about"
  components ||--o{ stock_counts : "counted in"
  components ||--o{ stock_movements : "ledger"
  device_units |o--o{ borrows : "assigned to"
  borrows ||--o{ returns : "returned in"
  returns |o--o| reports : "damaged return opens"
  filament_spools ||--o{ spool_movements : "usage and weigh-ins"
```

## The stock rule

Every counted item obeys this at all times, and the tests check it after every operation:

**available + on loan + held for review = total**

- **available** is `components.available_quantity`, what's on the shelf.
- **on loan** is the sum of `quantity - returned_quantity - lost_quantity` over its `borrowed` loans.
- **held** is the sum of `held_quantity` over its open reports (damaged returns waiting for a manager).
- **total** is `components.total_quantity`, everything the club owns.

For devices the counts come from their units, kept in sync by a trigger: total = units not lost or retired, available = units with status `available`.

## Tables

| Table | What a row is | Key rules |
| --- | --- | --- |
| `app_settings` | The one settings row | Club timezone (Asia/Riyadh), due hour (17), Edge Functions URL, app URL |
| `profiles` | One per account | Made by a trigger on sign-up. Role is `member`, `manager` or `admin`. `is_active` false blocks borrowing |
| `categories` | A category | Name unique, case-insensitive. Archived instead of deleted |
| `components` | A kind of item | `code` is generated: `C-001` counted, `D-001` devices. `0 ≤ available ≤ total`. Tracking can't change after creation |
| `device_units` | One physical device | Asset tag unique, case-insensitive. Status `available`, `borrowed`, `repair`, `lost` or `retired` |
| `borrows` | A loan or a request | Status `pending`, `rejected`, `cancelled`, `borrowed`, `returned` or `lost`. Overdue is worked out from `due_at`, never stored. One open loan per member per item. Device loans are always quantity 1 |
| `returns` | One return event | Partial returns are several rows. Condition `good`, `damaged` or `missing_parts` |
| `reports` | A problem with an item | Kind `damaged`, `missing_parts`, `lost` or `other`. Resolution `restored`, `written_off`, `repair` or `no_action` |
| `stock_counts` | A shelf count by a manager | Counted items only. `expected` is what was on the shelf according to the system |
| `stock_movements` | One ledger line | Written only by the RPCs. Kinds: `create`, `borrow`, `return`, `hold`, `restore`, `write_off`, `lost`, `count`, `adjust`, `unit_status` |
| `filament_spools` | One spool | `code` is `S-001`. Remaining = gross − tare, computed by the database. Status is worked out: sealed (`available`), `in_use` or `empty` |
| `spool_movements` | Usage or a weigh-in | Usage is positive and no more than what's left |
| `notifications` | One notice for one person | `dedupe_key` is unique, so a reminder never repeats. Email status `none`, `queued`, `sending`, `sent`, `skipped` or `failed` |
| `audit_log` | One catalog or people change | Written by triggers. Count-only changes are skipped since the ledger has them |
| `request_log` | One finished stock-changing call | Makes retries safe: the same request ID returns the first result |

## Times and dates

- Due dates are picked as calendar days. The database stores them as 17:00 Riyadh time on that day.
- "Today" for due-date checks and reminders is the Riyadh calendar day.
- Every timestamp is `timestamptz`, so the browser shows local time.

## Values waiting on Inventory Logic

These are placeholders in the seed and defaults, easy to change once the club decides:

- The category list
- Each item's minimum stock, and which items need approval
- The 100 g low-filament line (per spool, `low_threshold_grams`)
- Location naming (free text for now, like `Cabinet B · Bin 1`)
- A maximum loan length (none for now)
