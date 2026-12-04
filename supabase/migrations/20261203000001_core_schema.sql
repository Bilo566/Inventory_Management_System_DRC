-- Core tables for the DRC inventory
-- Stock only changes through the RPC functions in later migrations

create schema if not exists private;

-- Settings

create table public.app_settings (
  id boolean primary key default true check (id),
  club_timezone text not null default 'Asia/Riyadh',
  due_hour int not null default 17 check (due_hour between 0 and 23),
  -- Base URL of the Edge Functions, left empty until Deployment sets it
  functions_url text,
  app_url text not null default 'http://localhost:5173'
);
insert into public.app_settings default values;

-- People

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 1 and 100),
  email text not null,
  role text not null default 'member' check (role in ('member', 'manager', 'admin')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Catalog

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  sort_order int not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index categories_name_key on public.categories (lower(name));

create sequence private.count_item_code_seq;
create sequence private.unit_item_code_seq;
create sequence private.spool_code_seq;

create table public.components (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  category_id uuid not null references public.categories (id),
  part_number text,
  specs text,
  tracking text not null default 'count' check (tracking in ('count', 'unit')),
  total_quantity int not null default 0 check (total_quantity >= 0),
  available_quantity int not null default 0 check (available_quantity >= 0),
  minimum_stock int not null default 0 check (minimum_stock >= 0),
  location text not null check (char_length(btrim(location)) between 1 and 120),
  notes text,
  image_path text,
  requires_approval boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint available_within_total check (available_quantity <= total_quantity)
);
create index components_category_idx on public.components (category_id);

create table public.device_units (
  id uuid primary key default gen_random_uuid(),
  component_id uuid not null references public.components (id) on delete cascade,
  asset_tag text not null check (char_length(btrim(asset_tag)) between 1 and 40),
  serial_number text,
  status text not null default 'available'
    check (status in ('available', 'borrowed', 'repair', 'lost', 'retired')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index device_units_tag_key on public.device_units (upper(asset_tag));
create index device_units_component_idx on public.device_units (component_id);

-- Loans

create table public.borrows (
  id uuid primary key default gen_random_uuid(),
  component_id uuid not null references public.components (id),
  unit_id uuid references public.device_units (id),
  borrower_id uuid not null references public.profiles (id),
  quantity int not null check (quantity > 0),
  returned_quantity int not null default 0,
  lost_quantity int not null default 0,
  status text not null default 'pending'
    check (status in ('pending', 'rejected', 'cancelled', 'borrowed', 'returned', 'lost')),
  requested_at timestamptz not null default now(),
  borrowed_at timestamptz,
  due_at timestamptz not null,
  closed_at timestamptz,
  decided_by uuid references public.profiles (id),
  decision_note text,
  constraint returned_within_quantity check (returned_quantity between 0 and quantity),
  constraint lost_within_quantity check (lost_quantity between 0 and quantity - returned_quantity),
  constraint borrowed_has_date check (status not in ('borrowed', 'returned', 'lost') or borrowed_at is not null)
);
-- One open loan or request per member per item, the screens rely on it
create unique index borrows_one_open_key on public.borrows (component_id, borrower_id)
  where status in ('pending', 'borrowed');
create index borrows_borrower_idx on public.borrows (borrower_id);
create index borrows_status_idx on public.borrows (status, due_at);

create table public.returns (
  id uuid primary key default gen_random_uuid(),
  borrow_id uuid not null references public.borrows (id),
  quantity int not null check (quantity > 0),
  condition text not null check (condition in ('good', 'damaged', 'missing_parts')),
  note text,
  returned_by uuid not null references public.profiles (id),
  returned_at timestamptz not null default now()
);
create index returns_borrow_idx on public.returns (borrow_id);

-- Problems and counts

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  component_id uuid not null references public.components (id),
  unit_id uuid references public.device_units (id),
  borrow_id uuid references public.borrows (id),
  return_id uuid references public.returns (id),
  kind text not null check (kind in ('damaged', 'missing_parts', 'lost', 'other')),
  quantity int not null default 1 check (quantity > 0),
  -- Stock pulled off the shelf while a manager looks at it
  held_quantity int not null default 0,
  description text not null check (char_length(btrim(description)) between 1 and 2000),
  photo_path text,
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolution text check (resolution in ('restored', 'written_off', 'repair', 'no_action')),
  resolution_note text,
  reported_by uuid not null references public.profiles (id),
  reported_at timestamptz not null default now(),
  resolved_by uuid references public.profiles (id),
  resolved_at timestamptz,
  constraint held_within_quantity check (held_quantity between 0 and quantity),
  constraint resolved_has_resolution check ((status = 'resolved') = (resolution is not null))
);
create index reports_status_idx on public.reports (status, reported_at);
create index reports_component_idx on public.reports (component_id);

create table public.stock_counts (
  id uuid primary key default gen_random_uuid(),
  component_id uuid not null references public.components (id),
  expected int not null check (expected >= 0),
  counted int not null check (counted >= 0),
  note text,
  counted_by uuid not null references public.profiles (id),
  counted_at timestamptz not null default now()
);
create index stock_counts_component_idx on public.stock_counts (component_id, counted_at desc);

create table public.stock_movements (
  id bigint generated always as identity primary key,
  component_id uuid not null references public.components (id) on delete cascade,
  unit_id uuid references public.device_units (id) on delete set null,
  kind text not null check (kind in ('create', 'borrow', 'return', 'hold', 'restore', 'write_off',
    'lost', 'count', 'adjust', 'unit_status')),
  delta_available int not null default 0,
  delta_total int not null default 0,
  borrow_id uuid references public.borrows (id),
  report_id uuid references public.reports (id),
  count_id uuid references public.stock_counts (id),
  actor uuid references public.profiles (id),
  reason text,
  created_at timestamptz not null default now()
);
create index stock_movements_component_idx on public.stock_movements (component_id, created_at desc);

-- Filament

create table public.filament_spools (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  brand text not null check (char_length(btrim(brand)) between 1 and 60),
  material text not null check (char_length(btrim(material)) between 1 and 40),
  color text not null check (char_length(btrim(color)) between 1 and 40),
  diameter_mm numeric(4, 2) not null default 1.75 check (diameter_mm in (1.75, 2.85)),
  net_initial_grams numeric(8, 1) not null check (net_initial_grams > 0),
  tare_grams numeric(8, 1) not null default 0 check (tare_grams >= 0),
  gross_grams numeric(8, 1) not null check (gross_grams >= 0),
  remaining_grams numeric(8, 1) generated always as (greatest(gross_grams - tare_grams, 0)) stored,
  low_threshold_grams numeric(8, 1) not null default 100 check (low_threshold_grams >= 0),
  location text not null check (char_length(btrim(location)) between 1 and 120),
  notes text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.spool_movements (
  id bigint generated always as identity primary key,
  spool_id uuid not null references public.filament_spools (id) on delete cascade,
  kind text not null check (kind in ('create', 'usage', 'correction')),
  grams numeric(8, 1) not null,
  gross_before numeric(8, 1),
  gross_after numeric(8, 1) not null,
  project text,
  reason text,
  actor uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  constraint usage_is_positive check (kind <> 'usage' or grams > 0)
);
create index spool_movements_spool_idx on public.spool_movements (spool_id, created_at desc);

-- Notifications

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null,
  link text,
  -- Same key twice means the same reminder, so it gets skipped
  dedupe_key text not null unique,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  email_status text not null default 'none'
    check (email_status in ('none', 'queued', 'sending', 'sent', 'skipped', 'failed')),
  email_claimed_at timestamptz,
  emailed_at timestamptz,
  email_error text
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_email_idx on public.notifications (email_status) where email_status in ('queued', 'sending');

-- History

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor uuid,
  action text not null,
  table_name text not null,
  row_id text,
  before jsonb,
  after jsonb,
  at timestamptz not null default now()
);
create index audit_log_at_idx on public.audit_log (at desc);

create table public.request_log (
  request_id uuid primary key,
  user_id uuid not null,
  fn text not null,
  result jsonb not null,
  created_at timestamptz not null default now()
);

-- Triggers

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles for each row execute function private.touch_updated_at();
create trigger categories_touch before update on public.categories for each row execute function private.touch_updated_at();
create trigger components_touch before update on public.components for each row execute function private.touch_updated_at();
create trigger device_units_touch before update on public.device_units for each row execute function private.touch_updated_at();
create trigger spools_touch before update on public.filament_spools for each row execute function private.touch_updated_at();

-- C-001 for counted parts, D-001 for devices, S-001 for spools
create function private.set_component_code() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.code is null or new.code = '' then
    new.code := case new.tracking
      when 'unit' then 'D-' || lpad(nextval('private.unit_item_code_seq')::text, 3, '0')
      else 'C-' || lpad(nextval('private.count_item_code_seq')::text, 3, '0') end;
  end if;
  return new;
end $$;
create trigger components_code before insert on public.components for each row execute function private.set_component_code();

create function private.set_spool_code() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.code is null or new.code = '' then
    new.code := 'S-' || lpad(nextval('private.spool_code_seq')::text, 3, '0');
  end if;
  return new;
end $$;
create trigger spools_code before insert on public.filament_spools for each row execute function private.set_spool_code();

-- Switching tracking mode would orphan units or loans
create function private.lock_tracking() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.tracking <> old.tracking then
    raise exception 'tracking_locked' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger components_lock_tracking before update of tracking on public.components
  for each row execute function private.lock_tracking();

-- Device items take their counts from their units, so the two can't drift apart
create function private.sync_unit_counts() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
begin
  for target in
    select distinct x from unnest(array[
      case when tg_op <> 'INSERT' then old.component_id end,
      case when tg_op <> 'DELETE' then new.component_id end]) as x where x is not null
  loop
    update public.components c set
      total_quantity = s.total,
      available_quantity = s.available
    from (
      select count(*) filter (where u.status not in ('lost', 'retired'))::int as total,
             count(*) filter (where u.status = 'available')::int as available
      from public.device_units u where u.component_id = target
    ) s
    where c.id = target;
  end loop;
  return null;
end $$;
create trigger device_units_sync after insert or update of status, component_id or delete on public.device_units
  for each row execute function private.sync_unit_counts();

create function private.check_unit_parent() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.components where id = new.component_id and tracking = 'unit') then
    raise exception 'wrong_tracking' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger device_units_parent before insert or update of component_id on public.device_units
  for each row execute function private.check_unit_parent();

-- Every sign-up gets a profile, name comes from the sign-up form
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    coalesce(new.email, '')
  );
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.handle_user_email_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end $$;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.handle_user_email_change();

-- Audit trail for catalog and people changes
-- Count-only updates are skipped since the stock ledger already has them
create function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  -- Extra noisy columns come in as trigger arguments
  noise text[] := array['updated_at', 'available_quantity', 'total_quantity', 'gross_grams', 'remaining_grams'] || tg_argv;
  before_row jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  after_row jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and (before_row - noise) = (after_row - noise) then
    return null;
  end if;
  insert into public.audit_log (actor, action, table_name, row_id, before, after)
  values (auth.uid(), lower(tg_op), tg_table_name,
    coalesce(after_row ->> 'id', before_row ->> 'id'), before_row, after_row);
  return null;
end $$;

create trigger audit_profiles after update on public.profiles for each row execute function private.audit_row();
create trigger audit_categories after insert or update or delete on public.categories for each row execute function private.audit_row();
create trigger audit_components after insert or update or delete on public.components for each row execute function private.audit_row();
-- Loans flip unit status all day, the ledger covers those
create trigger audit_device_units after insert or update or delete on public.device_units for each row execute function private.audit_row('status');
create trigger audit_spools after insert or update or delete on public.filament_spools for each row execute function private.audit_row();
