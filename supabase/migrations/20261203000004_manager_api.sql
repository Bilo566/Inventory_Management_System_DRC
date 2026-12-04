-- API for managers and admins

-- Requests

create function public.list_requests() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('manager');
  -- Oldest first, first come first served
  return coalesce((
    select jsonb_agg(private.loan_json(b, true) || jsonb_build_object('available', c.available_quantity)
      order by b.requested_at)
    from public.borrows b join public.components c on c.id = b.component_id
    where b.status = 'pending'), '[]'::jsonb);
end $$;

create function public.approve_request(p_borrow_id uuid, p_due_date date default null, p_request_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles := private.require_role('manager');
  prior jsonb := private.replay(p_request_id, 'approve_request');
  b public.borrows;
  c public.components;
  borrower public.profiles;
  due timestamptz;
  unit public.device_units;
begin
  if prior is not null then return prior; end if;
  select * into b from public.borrows where id = p_borrow_id;
  if not found then perform private.fail('not_found'); end if;
  select * into c from public.components where id = b.component_id for update;
  select * into b from public.borrows where id = p_borrow_id for update;
  if b.status <> 'pending' then perform private.fail('wrong_status'); end if;
  if b.borrower_id = p.id then perform private.fail('self_approval'); end if;
  select * into borrower from public.profiles where id = b.borrower_id;
  if not borrower.is_active then perform private.fail('account_inactive'); end if;
  -- The manager can move the date, otherwise the member's pick has to still be in the future
  due := case when p_due_date is not null then private.due_at(p_due_date)
              else private.due_at((b.due_at at time zone (select club_timezone from public.app_settings))::date) end;
  if c.archived_at is not null then perform private.fail('not_found'); end if;
  if c.available_quantity < b.quantity then
    perform private.fail('insufficient_stock', jsonb_build_object('available', c.available_quantity));
  end if;
  if c.tracking = 'unit' then
    select * into unit from public.device_units
    where component_id = c.id and status = 'available' order by upper(asset_tag) limit 1 for update;
    update public.device_units set status = 'borrowed' where id = unit.id;
  else
    update public.components set available_quantity = available_quantity - b.quantity where id = c.id;
  end if;
  update public.borrows set status = 'borrowed', borrowed_at = now(), due_at = due, unit_id = unit.id,
    decided_by = p.id
  where id = b.id returning * into b;
  perform private.log_move(c.id, 'borrow', -b.quantity, 0, p_borrow => b.id, p_unit => unit.id);
  perform private.notify(b.borrower_id, 'request_approved', 'Request approved',
    'Your request for ' || b.quantity || ' × ' || c.name || ' was approved. Pick it up from ' || c.location || '.',
    '/items/' || c.code, 'approved:' || b.id, true);
  return private.remember(p_request_id, 'approve_request', private.loan_json(b, true));
end $$;

create function public.reject_request(p_borrow_id uuid, p_note text default null, p_request_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles := private.require_role('manager');
  prior jsonb := private.replay(p_request_id, 'reject_request');
  b public.borrows;
  c public.components;
  note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if prior is not null then return prior; end if;
  select * into b from public.borrows where id = p_borrow_id for update;
  if not found then perform private.fail('not_found'); end if;
  if b.status <> 'pending' then perform private.fail('wrong_status'); end if;
  select * into c from public.components where id = b.component_id;
  update public.borrows set status = 'rejected', closed_at = now(), decided_by = p.id, decision_note = note
  where id = b.id returning * into b;
  if b.borrower_id <> p.id then
    perform private.notify(b.borrower_id, 'request_rejected', 'Request not approved',
      'Your request for ' || b.quantity || ' × ' || c.name || ' was not approved'
        || coalesce(': ' || note, '') || '.',
      '/items/' || c.code, 'rejected:' || b.id, true);
  end if;
  return private.remember(p_request_id, 'reject_request', private.loan_json(b, true));
end $$;

-- Loans

-- active, overdue, closed or all
create function public.list_loans(p_filter text default 'active') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('manager');
  if p_filter not in ('active', 'overdue', 'closed', 'all') then
    perform private.fail('invalid_input', jsonb_build_object('field', 'filter'));
  end if;
  return coalesce((
    select jsonb_agg(private.loan_json(b, true) order by
      case when b.status = 'borrowed' then b.due_at end, b.closed_at desc nulls last)
    from public.borrows b
    where case p_filter
      when 'active' then b.status = 'borrowed'
      when 'overdue' then b.status = 'borrowed' and b.due_at < now()
      when 'closed' then b.status in ('returned', 'lost', 'rejected', 'cancelled')
      else true end), '[]'::jsonb);
end $$;

create function public.extend_loan(p_borrow_id uuid, p_due_date date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles := private.require_role('manager');
  b public.borrows;
  due timestamptz := private.due_at(p_due_date);
begin
  select * into b from public.borrows where id = p_borrow_id for update;
  if not found then perform private.fail('not_found'); end if;
  if b.status <> 'borrowed' then perform private.fail('wrong_status'); end if;
  update public.borrows set due_at = due where id = b.id returning * into b;
  return private.loan_json(b, true);
end $$;

-- Closes a loan that isn't coming back, total drops by what was still out
create function public.mark_loan_lost(p_borrow_id uuid, p_note text default null, p_request_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles := private.require_role('manager');
  prior jsonb := private.replay(p_request_id, 'mark_loan_lost');
  b public.borrows;
  c public.components;
  outstanding int;
begin
  if prior is not null then return prior; end if;
  select * into b from public.borrows where id = p_borrow_id;
  if not found then perform private.fail('not_found'); end if;
  select * into c from public.components where id = b.component_id for update;
  select * into b from public.borrows where id = p_borrow_id for update;
  if b.status <> 'borrowed' then perform private.fail('wrong_status'); end if;
  outstanding := b.quantity - b.returned_quantity - b.lost_quantity;
  update public.borrows set status = 'lost', lost_quantity = lost_quantity + outstanding, closed_at = now(),
    decision_note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), decision_note)
  where id = b.id returning * into b;
  if c.tracking = 'unit' then
    update public.device_units set status = 'lost' where id = b.unit_id;
  else
    update public.components set total_quantity = total_quantity - outstanding where id = c.id;
  end if;
  perform private.log_move(c.id, 'lost', 0, -outstanding, p_borrow => b.id, p_unit => b.unit_id,
    p_reason => nullif(btrim(coalesce(p_note, '')), ''));
  return private.remember(p_request_id, 'mark_loan_lost', private.loan_json(b, true));
end $$;

-- Reports

create function public.list_reports(p_status text default 'open') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('manager');
  if p_status not in ('open', 'resolved', 'all') then
    perform private.fail('invalid_input', jsonb_build_object('field', 'status'));
  end if;
  return coalesce((
    select jsonb_agg(private.report_json(r, true) order by r.reported_at desc)
    from public.reports r where p_status = 'all' or r.status = p_status), '[]'::jsonb);
end $$;

-- restored, written_off, repair (devices) or no_action
create function public.resolve_report(p_report_id uuid, p_resolution text, p_note text default null, p_request_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles := private.require_role('manager');
  prior jsonb := private.replay(p_request_id, 'resolve_report');
  r public.reports;
  c public.components;
  unit public.device_units;
  note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if prior is not null then return prior; end if;
  select * into r from public.reports where id = p_report_id;
  if not found then perform private.fail('not_found'); end if;
  select * into c from public.components where id = r.component_id for update;
  select * into r from public.reports where id = p_report_id for update;
  if r.status <> 'open' then perform private.fail('wrong_status'); end if;
  if p_resolution is null or p_resolution not in ('restored', 'written_off', 'repair', 'no_action') then
    perform private.fail('invalid_resolution');
  end if;

  if r.unit_id is not null then
    select * into unit from public.device_units where id = r.unit_id for update;
    -- A unit still out on loan gets sorted through the loan instead
    if unit.status = 'borrowed' and p_resolution <> 'no_action' then perform private.fail('wrong_status'); end if;
    if p_resolution = 'restored' then
      update public.device_units set status = 'available' where id = unit.id;
    elsif p_resolution = 'repair' then
      update public.device_units set status = 'repair' where id = unit.id;
    elsif p_resolution = 'written_off' then
      update public.device_units set status = 'retired' where id = unit.id;
    end if;
    perform private.log_move(c.id, case p_resolution when 'written_off' then 'write_off' when 'restored' then 'restore' else 'unit_status' end,
      (case when p_resolution = 'restored' and unit.status <> 'available' then 1 else 0 end)
        - (case when p_resolution in ('repair', 'written_off') and unit.status = 'available' then 1 else 0 end),
      case when p_resolution = 'written_off' and unit.status not in ('lost', 'retired') then -1 else 0 end,
      p_report => r.id, p_unit => unit.id, p_reason => note);
  elsif p_resolution = 'repair' then
    perform private.fail('invalid_resolution');
  elsif r.held_quantity > 0 then
    -- Held stock has to land somewhere, back on the shelf or out of the total
    if p_resolution = 'restored' then
      update public.components set available_quantity = available_quantity + r.held_quantity where id = c.id;
      perform private.log_move(c.id, 'restore', r.held_quantity, 0, p_report => r.id, p_reason => note);
    elsif p_resolution = 'written_off' then
      update public.components set total_quantity = total_quantity - r.held_quantity where id = c.id;
      perform private.log_move(c.id, 'write_off', 0, -r.held_quantity, p_report => r.id, p_reason => note);
    else
      perform private.fail('invalid_resolution');
    end if;
  elsif p_resolution = 'written_off' then
    -- Shelf report, the broken ones come out of available and total together
    if c.available_quantity < r.quantity then
      perform private.fail('insufficient_stock', jsonb_build_object('available', c.available_quantity));
    end if;
    update public.components set available_quantity = available_quantity - r.quantity,
      total_quantity = total_quantity - r.quantity where id = c.id;
    perform private.log_move(c.id, 'write_off', -r.quantity, -r.quantity, p_report => r.id, p_reason => note);
  elsif p_resolution = 'restored' then
    perform private.fail('invalid_resolution');
  end if;

  update public.reports set status = 'resolved', resolution = p_resolution, resolution_note = note,
    held_quantity = 0, resolved_by = p.id, resolved_at = now()
  where id = r.id returning * into r;
  return private.remember(p_request_id, 'resolve_report', private.report_json(r, true));
end $$;

-- Counts and adjustments

-- Counted parts only, devices get checked unit by unit
create function public.record_stock_count(p_code text, p_counted int, p_note text default null, p_request_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles := private.require_role('manager');
  prior jsonb := private.replay(p_request_id, 'record_stock_count');
  c public.components;
  sc public.stock_counts;
  delta int;
begin
  if prior is not null then return prior; end if;
  c := private.lock_item(p_code);
  if c.tracking <> 'count' then perform private.fail('wrong_tracking'); end if;
  if p_counted is null or p_counted < 0 then perform private.fail('invalid_quantity'); end if;
  delta := p_counted - c.available_quantity;
  insert into public.stock_counts (component_id, expected, counted, note, counted_by)
  values (c.id, c.available_quantity, p_counted, nullif(btrim(coalesce(p_note, '')), ''), p.id) returning * into sc;
  if delta <> 0 then
    update public.components set available_quantity = p_counted, total_quantity = total_quantity + delta
    where id = c.id returning * into c;
    perform private.log_move(c.id, 'count', delta, delta, p_count => sc.id, p_reason => sc.note);
  end if;
  return private.remember(p_request_id, 'record_stock_count', jsonb_build_object(
    'id', sc.id, 'componentId', c.code, 'expected', sc.expected, 'counted', sc.counted,
    'difference', sc.counted - sc.expected, 'note', sc.note, 'countedAt', sc.counted_at,
    'item', private.item_json(c)));
end $$;

-- New stock or a found box, available and total move together
create function public.adjust_stock(p_code text, p_delta int, p_reason text, p_request_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles := private.require_role('manager');
  prior jsonb := private.replay(p_request_id, 'adjust_stock');
  c public.components;
  reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if prior is not null then return prior; end if;
  c := private.lock_item(p_code);
  if c.tracking <> 'count' then perform private.fail('wrong_tracking'); end if;
  if p_delta is null or p_delta = 0 then perform private.fail('invalid_quantity'); end if;
  if reason is null then perform private.fail('note_required'); end if;
  if c.available_quantity + p_delta < 0 then
    perform private.fail('insufficient_stock', jsonb_build_object('available', c.available_quantity));
  end if;
  update public.components set available_quantity = available_quantity + p_delta,
    total_quantity = total_quantity + p_delta where id = c.id returning * into c;
  perform private.log_move(c.id, 'adjust', p_delta, p_delta, p_reason => reason);
  return private.remember(p_request_id, 'adjust_stock', private.item_json(c));
end $$;

create function public.list_stock_counts(p_code text default null, p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('manager');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', sc.id, 'componentId', c.code, 'componentName', c.name, 'expected', sc.expected,
      'counted', sc.counted, 'difference', sc.counted - sc.expected, 'note', sc.note,
      'countedBy', sc.counted_by, 'countedByName', pr.full_name, 'countedAt', sc.counted_at)
      order by sc.counted_at desc)
    from (select * from public.stock_counts order by counted_at desc) sc
    join public.components c on c.id = sc.component_id
    join public.profiles pr on pr.id = sc.counted_by
    where p_code is null or c.code = upper(btrim(p_code))
    limit least(greatest(p_limit, 1), 500)), '[]'::jsonb);
end $$;

create function public.list_movements(p_code text default null, p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('manager');
  return coalesce((
    select jsonb_agg(x.j order by x.created_at desc)
    from (
      select m.created_at, jsonb_build_object(
        'id', m.id, 'componentId', c.code, 'componentName', c.name, 'kind', m.kind,
        'deltaAvailable', m.delta_available, 'deltaTotal', m.delta_total, 'assetTag', u.asset_tag,
        'borrowId', m.borrow_id, 'reportId', m.report_id, 'reason', m.reason,
        'actorName', pr.full_name, 'createdAt', m.created_at) as j
      from public.stock_movements m
      join public.components c on c.id = m.component_id
      left join public.device_units u on u.id = m.unit_id
      left join public.profiles pr on pr.id = m.actor
      where p_code is null or c.code = upper(btrim(p_code))
      order by m.created_at desc, m.id desc
      limit least(greatest(p_limit, 1), 500)) x), '[]'::jsonb);
end $$;

-- Dashboard numbers for the last N days
create function public.dashboard_stats(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  since timestamptz := now() - make_interval(days => least(greatest(p_days, 1), 365));
begin
  perform private.require_role('manager');
  return jsonb_build_object(
    'days', least(greatest(p_days, 1), 365),
    'partsUsed', (select coalesce(sum(b.quantity), 0) from public.borrows b
                  where b.borrowed_at >= since and b.status in ('borrowed', 'returned', 'lost')),
    'borrowCount', (select count(*) from public.borrows b
                    where b.borrowed_at >= since and b.status in ('borrowed', 'returned', 'lost')),
    'returnCount', (select count(*) from public.returns r where r.returned_at >= since),
    'pendingCount', (select count(*) from public.borrows b where b.status = 'pending'),
    'openReportCount', (select count(*) from public.reports r where r.status = 'open'),
    'overdue', coalesce((select jsonb_agg(private.loan_json(b, true) order by b.due_at)
                         from public.borrows b where b.status = 'borrowed' and b.due_at < now()), '[]'::jsonb),
    'lowStock', coalesce((select jsonb_agg(private.item_json(c) order by c.available_quantity, c.name)
                          from public.components c
                          where c.archived_at is null and c.available_quantity <= c.minimum_stock
                            and (c.minimum_stock > 0 or c.available_quantity = 0)), '[]'::jsonb),
    -- Unaccounted = shelf gaps from counts, lost loans and devices marked lost
    'unaccounted', coalesce((
      select jsonb_agg(u.j order by u.at desc) from (
        select sc.counted_at as at, jsonb_build_object('key', 'count:' || sc.id, 'name', c.name, 'componentId', c.code,
          'missing', sc.expected - sc.counted, 'source', 'count', 'at', sc.counted_at) as j
        from public.stock_counts sc join public.components c on c.id = sc.component_id
        where sc.counted < sc.expected and sc.counted_at >= since
        union all
        select b.closed_at, jsonb_build_object('key', 'loan:' || b.id, 'name', c.name, 'componentId', c.code,
          'missing', b.lost_quantity, 'source', 'loan', 'borrowerName', pr.full_name, 'at', b.closed_at)
        from public.borrows b join public.components c on c.id = b.component_id
        join public.profiles pr on pr.id = b.borrower_id
        where b.status = 'lost' and b.closed_at >= since
        union all
        select du.updated_at, jsonb_build_object('key', 'unit:' || du.id, 'name', c.name || ' (' || du.asset_tag || ')',
          'componentId', c.code, 'missing', 1, 'source', 'unit', 'at', du.updated_at)
        from public.device_units du join public.components c on c.id = du.component_id
        where du.status = 'lost'
          and not exists (select 1 from public.borrows b where b.unit_id = du.id and b.status = 'lost')) u), '[]'::jsonb));
end $$;

-- Catalog editing

-- Creates when there's no code, otherwise updates, counts can't be set here
create function public.save_item(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_role('manager');
  c public.components;
  is_new boolean := nullif(btrim(coalesce(p ->> 'code', '')), '') is null;
  initial int := coalesce((p ->> 'initialQuantity')::int, 0);
begin
  if nullif(btrim(coalesce(p ->> 'name', '')), '') is null then perform private.fail('invalid_input', '{"field":"name"}'); end if;
  if nullif(btrim(coalesce(p ->> 'location', '')), '') is null then perform private.fail('invalid_input', '{"field":"location"}'); end if;
  if not exists (select 1 from public.categories where id = (p ->> 'categoryId')::uuid and archived_at is null) then
    perform private.fail('invalid_input', '{"field":"categoryId"}');
  end if;
  if coalesce((p ->> 'minimumStock')::int, 0) < 0 then perform private.fail('invalid_input', '{"field":"minimumStock"}'); end if;

  if is_new then
    if coalesce(p ->> 'tracking', 'count') not in ('count', 'unit') then perform private.fail('invalid_input', '{"field":"tracking"}'); end if;
    if initial < 0 or (coalesce(p ->> 'tracking', 'count') = 'unit' and initial <> 0) then
      perform private.fail('invalid_quantity');
    end if;
    insert into public.components (name, category_id, part_number, specs, tracking, total_quantity, available_quantity,
      minimum_stock, location, notes, image_path, requires_approval)
    values (btrim(p ->> 'name'), (p ->> 'categoryId')::uuid, nullif(btrim(coalesce(p ->> 'partNumber', '')), ''),
      nullif(btrim(coalesce(p ->> 'specs', '')), ''), coalesce(p ->> 'tracking', 'count'), initial, initial,
      coalesce((p ->> 'minimumStock')::int, 0), btrim(p ->> 'location'), nullif(btrim(coalesce(p ->> 'notes', '')), ''),
      nullif(p ->> 'imagePath', ''), coalesce((p ->> 'requiresApproval')::boolean, false))
    returning * into c;
    perform private.log_move(c.id, 'create', initial, initial, p_reason => 'New item');
  else
    c := private.lock_item(p ->> 'code');
    update public.components set
      name = btrim(p ->> 'name'),
      category_id = (p ->> 'categoryId')::uuid,
      part_number = nullif(btrim(coalesce(p ->> 'partNumber', '')), ''),
      specs = nullif(btrim(coalesce(p ->> 'specs', '')), ''),
      minimum_stock = coalesce((p ->> 'minimumStock')::int, 0),
      location = btrim(p ->> 'location'),
      notes = nullif(btrim(coalesce(p ->> 'notes', '')), ''),
      image_path = case when p ? 'imagePath' then nullif(p ->> 'imagePath', '') else image_path end,
      requires_approval = coalesce((p ->> 'requiresApproval')::boolean, requires_approval)
    where id = c.id returning * into c;
  end if;
  return private.item_json(c);
exception when invalid_text_representation or numeric_value_out_of_range then
  perform private.fail('invalid_input');
end $$;

-- Archived items vanish from members, open loans have to be closed first
create function public.archive_item(p_code text, p_archived boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_role('manager');
  c public.components;
begin
  select * into c from public.components where code = upper(btrim(p_code)) for update;
  if not found then perform private.fail('not_found'); end if;
  if p_archived and exists (select 1 from public.borrows where component_id = c.id and status in ('pending', 'borrowed')) then
    perform private.fail('has_open_loans');
  end if;
  update public.components set archived_at = case when p_archived then coalesce(archived_at, now()) end
  where id = c.id returning * into c;
  return private.item_json(c);
end $$;

create function public.list_units(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.components;
begin
  perform private.require_role('manager');
  select * into c from public.components where code = upper(btrim(p_code));
  if not found then perform private.fail('not_found'); end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', u.id, 'componentId', c.code, 'assetTag', u.asset_tag, 'serialNumber', u.serial_number,
      'status', u.status, 'notes', u.notes,
      'borrowerName', (select pr.full_name from public.borrows b join public.profiles pr on pr.id = b.borrower_id
                       where b.unit_id = u.id and b.status = 'borrowed'),
      'updatedAt', u.updated_at) order by upper(u.asset_tag))
    from public.device_units u where u.component_id = c.id), '[]'::jsonb);
end $$;

-- New units start available, edits only touch the labels
create function public.save_unit(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_role('manager');
  c public.components;
  u public.device_units;
  tag text := upper(nullif(btrim(coalesce(p ->> 'assetTag', '')), ''));
begin
  if tag is null then perform private.fail('invalid_input', '{"field":"assetTag"}'); end if;
  if p ->> 'id' is null then
    c := private.lock_item(p ->> 'componentId');
    if c.tracking <> 'unit' then perform private.fail('wrong_tracking'); end if;
    insert into public.device_units (component_id, asset_tag, serial_number, notes)
    values (c.id, tag, nullif(btrim(coalesce(p ->> 'serialNumber', '')), ''), nullif(btrim(coalesce(p ->> 'notes', '')), ''))
    returning * into u;
    perform private.log_move(c.id, 'create', 1, 1, p_unit => u.id, p_reason => 'New unit ' || tag);
  else
    update public.device_units set asset_tag = tag,
      serial_number = nullif(btrim(coalesce(p ->> 'serialNumber', '')), ''),
      notes = nullif(btrim(coalesce(p ->> 'notes', '')), '')
    where id = (p ->> 'id')::uuid returning * into u;
    if not found then perform private.fail('not_found'); end if;
  end if;
  return jsonb_build_object('id', u.id, 'assetTag', u.asset_tag, 'serialNumber', u.serial_number,
    'status', u.status, 'notes', u.notes);
exception when unique_violation then
  perform private.fail('duplicate');
end $$;

-- Borrowed only changes through loans, everything else is the manager's call
create function public.set_unit_status(p_unit_id uuid, p_status text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_role('manager');
  u public.device_units;
  c public.components;
  before_avail int;
  before_total int;
begin
  select * into u from public.device_units where id = p_unit_id;
  if not found then perform private.fail('not_found'); end if;
  select * into c from public.components where id = u.component_id for update;
  select * into u from public.device_units where id = p_unit_id for update;
  if p_status is null or p_status not in ('available', 'repair', 'lost', 'retired') or u.status = 'borrowed' then
    perform private.fail('wrong_status');
  end if;
  if u.status = p_status then return jsonb_build_object('id', u.id, 'assetTag', u.asset_tag, 'status', u.status); end if;
  before_avail := c.available_quantity;
  before_total := c.total_quantity;
  update public.device_units set status = p_status where id = u.id returning * into u;
  select * into c from public.components where id = c.id;
  perform private.log_move(c.id, 'unit_status', c.available_quantity - before_avail, c.total_quantity - before_total,
    p_unit => u.id, p_reason => coalesce(nullif(btrim(coalesce(p_note, '')), ''), 'Set to ' || p_status));
  return jsonb_build_object('id', u.id, 'assetTag', u.asset_tag, 'status', u.status);
end $$;

-- Spools

create function public.save_spool(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_role('manager');
  s public.filament_spools;
  net numeric := (p ->> 'initialWeightGrams')::numeric;
  tare numeric := coalesce((p ->> 'tareGrams')::numeric, 0);
begin
  if nullif(btrim(coalesce(p ->> 'brand', '')), '') is null then perform private.fail('invalid_input', '{"field":"brand"}'); end if;
  if nullif(btrim(coalesce(p ->> 'material', '')), '') is null then perform private.fail('invalid_input', '{"field":"material"}'); end if;
  if nullif(btrim(coalesce(p ->> 'color', '')), '') is null then perform private.fail('invalid_input', '{"field":"color"}'); end if;
  if nullif(btrim(coalesce(p ->> 'location', '')), '') is null then perform private.fail('invalid_input', '{"field":"location"}'); end if;
  if net is null or net <= 0 then perform private.fail('invalid_input', '{"field":"initialWeightGrams"}'); end if;
  if tare < 0 then perform private.fail('invalid_input', '{"field":"tareGrams"}'); end if;

  if p ->> 'code' is null then
    insert into public.filament_spools (brand, material, color, diameter_mm, net_initial_grams, tare_grams, gross_grams,
      low_threshold_grams, location, notes)
    values (btrim(p ->> 'brand'), btrim(p ->> 'material'), btrim(p ->> 'color'),
      coalesce((p ->> 'diameterMm')::numeric, 1.75), net, tare,
      -- A new spool is full unless someone weighed it already
      coalesce((p ->> 'grossGrams')::numeric, net + tare),
      coalesce((p ->> 'lowThresholdGrams')::numeric, 100), btrim(p ->> 'location'), nullif(btrim(coalesce(p ->> 'notes', '')), ''))
    returning * into s;
    insert into public.spool_movements (spool_id, kind, grams, gross_after, reason, actor)
    values (s.id, 'create', 0, s.gross_grams, 'New spool', me.id);
  else
    update public.filament_spools set brand = btrim(p ->> 'brand'), material = btrim(p ->> 'material'),
      color = btrim(p ->> 'color'), diameter_mm = coalesce((p ->> 'diameterMm')::numeric, diameter_mm),
      net_initial_grams = net, tare_grams = tare,
      low_threshold_grams = coalesce((p ->> 'lowThresholdGrams')::numeric, low_threshold_grams),
      location = btrim(p ->> 'location'), notes = nullif(btrim(coalesce(p ->> 'notes', '')), '')
    where code = upper(btrim(p ->> 'code')) returning * into s;
    if not found then perform private.fail('not_found'); end if;
  end if;
  return private.spool_json(s);
exception
  when check_violation then perform private.fail('invalid_input');
  when invalid_text_representation or numeric_value_out_of_range then perform private.fail('invalid_input');
end $$;

create function public.archive_spool(p_code text, p_archived boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_role('manager');
  s public.filament_spools;
begin
  update public.filament_spools set archived_at = case when p_archived then coalesce(archived_at, now()) end
  where code = upper(btrim(p_code)) returning * into s;
  if not found then perform private.fail('not_found'); end if;
  return private.spool_json(s);
end $$;

-- Weigh-in on the scale replaces the gross weight, the ledger keeps the old one
create function public.correct_spool_weight(p_code text, p_gross_grams numeric, p_reason text, p_request_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_role('manager');
  prior jsonb := private.replay(p_request_id, 'correct_spool_weight');
  s public.filament_spools;
  before numeric;
  reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if prior is not null then return prior; end if;
  select * into s from public.filament_spools where code = upper(btrim(p_code)) for update;
  if not found then perform private.fail('not_found'); end if;
  if p_gross_grams is null or p_gross_grams < 0 then perform private.fail('invalid_quantity'); end if;
  if reason is null then perform private.fail('note_required'); end if;
  before := s.gross_grams;
  update public.filament_spools set gross_grams = round(p_gross_grams, 1) where id = s.id returning * into s;
  insert into public.spool_movements (spool_id, kind, grams, gross_before, gross_after, reason, actor)
  values (s.id, 'correction', s.gross_grams - before, before, s.gross_grams, reason, me.id);
  return private.remember(p_request_id, 'correct_spool_weight', private.spool_json(s));
end $$;

-- Categories

create function public.save_category(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_role('manager');
  cat public.categories;
  nm text := nullif(btrim(coalesce(p ->> 'name', '')), '');
begin
  if nm is null then perform private.fail('invalid_input', '{"field":"name"}'); end if;
  if p ->> 'id' is null then
    insert into public.categories (name, sort_order) values (nm, coalesce((p ->> 'sortOrder')::int, 0)) returning * into cat;
  else
    update public.categories set name = nm, sort_order = coalesce((p ->> 'sortOrder')::int, sort_order)
    where id = (p ->> 'id')::uuid returning * into cat;
    if not found then perform private.fail('not_found'); end if;
  end if;
  return jsonb_build_object('id', cat.id, 'name', cat.name, 'sortOrder', cat.sort_order, 'archived', cat.archived_at is not null);
exception when unique_violation then
  perform private.fail('duplicate');
end $$;

create function public.archive_category(p_id uuid, p_archived boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_role('manager');
  cat public.categories;
begin
  if p_archived and exists (select 1 from public.components where category_id = p_id and archived_at is null) then
    perform private.fail('in_use');
  end if;
  update public.categories set archived_at = case when p_archived then coalesce(archived_at, now()) end
  where id = p_id returning * into cat;
  if not found then perform private.fail('not_found'); end if;
  return jsonb_build_object('id', cat.id, 'name', cat.name, 'sortOrder', cat.sort_order, 'archived', cat.archived_at is not null);
end $$;
