-- Internal helpers the API functions share
-- They live in the private schema so the API never exposes them

-- Errors: message is a stable code the frontend maps to a friendly sentence, detail carries numbers
create function private.fail(code text, detail jsonb default null) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'P0001', message = code, detail = coalesce(detail, '{}'::jsonb)::text;
end $$;

-- The caller's profile, refused when signed out or switched off
create function private.me() returns public.profiles
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.profiles;
begin
  if auth.uid() is null then perform private.fail('not_signed_in'); end if;
  select * into p from public.profiles where id = auth.uid();
  if not found then perform private.fail('not_signed_in'); end if;
  if not p.is_active then perform private.fail('account_inactive'); end if;
  return p;
end $$;

create function private.role_rank(r text) returns int
language sql immutable set search_path = '' as $$
  select case r when 'admin' then 3 when 'manager' then 2 when 'member' then 1 else 0 end $$;

-- Same as me() but also checks the role is high enough
create function private.require_role(min_role text) returns public.profiles
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.profiles := private.me();
begin
  if private.role_rank(p.role) < private.role_rank(min_role) then perform private.fail('forbidden'); end if;
  return p;
end $$;

-- Used by RLS and storage policies, so it can't raise
create function private.has_role(min_role text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and is_active and private.role_rank(role) >= private.role_rank(min_role)) $$;

-- Request IDs: a repeat returns the first answer instead of running twice
create function private.replay(request_id uuid, fn text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  saved public.request_log;
begin
  if request_id is null then return null; end if;
  -- Two tabs racing with one ID wait here instead of both running
  perform pg_advisory_xact_lock(hashtextextended(request_id::text, 0));
  select * into saved from public.request_log where request_log.request_id = replay.request_id;
  if not found then return null; end if;
  if saved.user_id <> auth.uid() or saved.fn <> replay.fn then perform private.fail('duplicate'); end if;
  return saved.result;
end $$;

create function private.remember(request_id uuid, fn text, result jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if request_id is not null then
    insert into public.request_log (request_id, user_id, fn, result) values (request_id, auth.uid(), fn, result);
  end if;
  return result;
end $$;

-- Due dates are calendar days in the club's timezone, the time comes from settings
create function private.club_today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone (select club_timezone from public.app_settings))::date $$;

create function private.due_at(d date) returns timestamptz
language plpgsql stable set search_path = '' as $$
declare
  s public.app_settings;
begin
  select * into s from public.app_settings;
  if d is null then perform private.fail('due_date_past'); end if;
  if d < private.club_today() then perform private.fail('due_date_past'); end if;
  return (d + make_time(s.due_hour, 0, 0)) at time zone s.club_timezone;
end $$;

-- Ledger line for anything that moves stock
create function private.log_move(
  p_component uuid, p_kind text, p_delta_available int, p_delta_total int,
  p_borrow uuid default null, p_report uuid default null, p_count uuid default null,
  p_unit uuid default null, p_reason text default null
) returns void
language sql security definer set search_path = '' as $$
  insert into public.stock_movements (component_id, unit_id, kind, delta_available, delta_total,
    borrow_id, report_id, count_id, actor, reason)
  values (p_component, p_unit, p_kind, p_delta_available, p_delta_total,
    p_borrow, p_report, p_count, auth.uid(), p_reason) $$;

-- The rule every item obeys: available + on loan + held = total
create function private.stock_ok(p_component uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case c.tracking
    when 'count' then c.available_quantity
      + coalesce((select sum(b.quantity - b.returned_quantity - b.lost_quantity) from public.borrows b
                  where b.component_id = c.id and b.status = 'borrowed'), 0)
      + coalesce((select sum(r.held_quantity) from public.reports r
                  where r.component_id = c.id and r.status = 'open'), 0)
      = c.total_quantity
    else c.available_quantity = (select count(*) from public.device_units u where u.component_id = c.id and u.status = 'available')
      and c.total_quantity = (select count(*) from public.device_units u where u.component_id = c.id and u.status not in ('lost', 'retired'))
      and (select count(*) from public.device_units u where u.component_id = c.id and u.status = 'borrowed')
        = (select count(*) from public.borrows b where b.component_id = c.id and b.status = 'borrowed')
    end
  from public.components c where c.id = p_component $$;

-- Notifications, email ones get queued for the sender
create function private.notify(
  p_user uuid, p_kind text, p_title text, p_body text, p_link text, p_dedupe text, p_email boolean
) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, title, body, link, dedupe_key, email_status)
  values (p_user, p_kind, p_title, p_body, p_link, p_dedupe, case when p_email then 'queued' else 'none' end)
  on conflict (dedupe_key) do nothing $$;

create function private.notify_managers(
  p_kind text, p_title text, p_body text, p_link text, p_dedupe text
) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, title, body, link, dedupe_key)
  select p.id, p_kind, p_title, p_body, p_link, p_dedupe || ':' || p.id
  from public.profiles p
  where p.is_active and p.role in ('manager', 'admin') and p.id is distinct from auth.uid()
  on conflict (dedupe_key) do nothing $$;

-- JSON shapes the frontend reads, camelCase to match src/types/inventory.ts

create function private.loan_status(b public.borrows) returns text
language sql stable set search_path = '' as $$
  select case when b.status = 'borrowed' and b.due_at < now() then 'overdue' else b.status end $$;

create function private.item_json(c public.components) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', c.code,
    'uuid', c.id,
    'code', c.code,
    'name', c.name,
    'category', cat.name,
    'categoryId', c.category_id,
    'partNumber', c.part_number,
    'specs', c.specs,
    'quantity', c.available_quantity,
    'totalQuantity', c.total_quantity,
    'minimumStock', c.minimum_stock,
    'location', c.location,
    'notes', c.notes,
    'tracking', c.tracking,
    'requiresApproval', c.requires_approval,
    'imagePath', c.image_path,
    'archived', c.archived_at is not null,
    'onLoan', coalesce(l.on_loan, 0),
    'nextDueAt', l.next_due,
    'held', coalesce(h.held, 0),
    'updatedAt', c.updated_at)
  from public.categories cat
  left join lateral (
    select sum(b.quantity - b.returned_quantity - b.lost_quantity)::int as on_loan, min(b.due_at) as next_due
    from public.borrows b where b.component_id = c.id and b.status = 'borrowed') l on true
  left join lateral (
    select sum(r.held_quantity)::int as held
    from public.reports r where r.component_id = c.id and r.status = 'open') h on true
  where cat.id = c.category_id $$;

-- Names only go out to managers, members get their own loans
create function private.loan_json(b public.borrows, with_names boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', b.id,
    'componentId', c.code,
    'componentName', c.name,
    'location', c.location,
    'tracking', c.tracking,
    'unitId', b.unit_id,
    'assetTag', u.asset_tag,
    'borrowerId', b.borrower_id,
    'borrowerName', case when with_names or b.borrower_id = auth.uid() then p.full_name end,
    'borrowerEmail', case when with_names then p.email end,
    -- Outstanding while out, so the return dialog can use it as is
    'quantity', case when b.status = 'borrowed' then b.quantity - b.returned_quantity - b.lost_quantity else b.quantity end,
    'requestedQuantity', b.quantity,
    'returnedQuantity', b.returned_quantity,
    'lostQuantity', b.lost_quantity,
    'status', private.loan_status(b),
    'requestedAt', b.requested_at,
    'borrowedAt', coalesce(b.borrowed_at, b.requested_at),
    'dueAt', b.due_at,
    'returnedAt', case when b.status = 'returned' then b.closed_at end,
    'closedAt', b.closed_at,
    'decisionNote', b.decision_note,
    'decidedByName', case when with_names then d.full_name end)
  from public.components c
  join public.profiles p on p.id = b.borrower_id
  left join public.device_units u on u.id = b.unit_id
  left join public.profiles d on d.id = b.decided_by
  where c.id = b.component_id $$;

create function private.spool_json(s public.filament_spools) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', s.code,
    'uuid', s.id,
    'code', s.code,
    'brand', s.brand,
    'material', s.material,
    'color', s.color,
    'diameterMm', s.diameter_mm,
    'initialWeightGrams', s.net_initial_grams,
    'tareGrams', s.tare_grams,
    'grossGrams', s.gross_grams,
    'remainingWeightGrams', s.remaining_grams,
    'lowThresholdGrams', s.low_threshold_grams,
    'low', s.remaining_grams > 0 and s.remaining_grams <= s.low_threshold_grams,
    'location', s.location,
    'notes', s.notes,
    'status', case when s.remaining_grams <= 0 then 'empty'
                   when s.remaining_grams < s.net_initial_grams then 'in_use'
                   else 'available' end,
    'archived', s.archived_at is not null,
    'updatedAt', s.updated_at) $$;

create function private.report_json(r public.reports, with_names boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id,
    'componentId', c.code,
    'componentName', c.name,
    'location', c.location,
    'tracking', c.tracking,
    'unitId', r.unit_id,
    'assetTag', u.asset_tag,
    'borrowId', r.borrow_id,
    'kind', r.kind,
    'quantity', r.quantity,
    'heldQuantity', r.held_quantity,
    'description', r.description,
    'photoPath', r.photo_path,
    'status', r.status,
    'resolution', r.resolution,
    'resolutionNote', r.resolution_note,
    'reportedBy', r.reported_by,
    'reportedByName', case when with_names or r.reported_by = auth.uid() then p.full_name end,
    'reportedAt', r.reported_at,
    'resolvedByName', case when with_names then rp.full_name end,
    'resolvedAt', r.resolved_at)
  from public.components c
  join public.profiles p on p.id = r.reported_by
  left join public.device_units u on u.id = r.unit_id
  left join public.profiles rp on rp.id = r.resolved_by
  where c.id = r.component_id $$;

create function private.member_json(p public.profiles) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.full_name, 'email', p.email, 'role', p.role,
    'isActive', p.is_active, 'createdAt', p.created_at) $$;

-- Locks and returns an item by code, archived ones are refused
create function private.lock_item(p_code text) returns public.components
language plpgsql security definer set search_path = '' as $$
declare
  c public.components;
begin
  select * into c from public.components where code = upper(btrim(p_code)) for update;
  if not found or c.archived_at is not null then perform private.fail('not_found'); end if;
  return c;
end $$;
