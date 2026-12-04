-- API every signed-in member can call
-- All functions return JSON shaped like src/types/inventory.ts

-- Session

create function public.get_me() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.profiles;
begin
  if auth.uid() is null then perform private.fail('not_signed_in'); end if;
  select * into p from public.profiles where id = auth.uid();
  if not found then perform private.fail('not_signed_in'); end if;
  -- Switched-off accounts still get their profile so the app can explain why
  return private.member_json(p);
end $$;

create function public.update_my_profile(p_full_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles := private.me();
begin
  if p_full_name is null or char_length(btrim(p_full_name)) not between 1 and 100 then
    perform private.fail('invalid_input', jsonb_build_object('field', 'fullName'));
  end if;
  update public.profiles set full_name = btrim(p_full_name) where id = p.id returning * into p;
  return private.member_json(p);
end $$;

-- Catalog reads

create function public.list_categories(p_include_archived boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.me();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', cat.id, 'name', cat.name, 'sortOrder', cat.sort_order,
      'archived', cat.archived_at is not null,
      'itemCount', (select count(*) from public.components c where c.category_id = cat.id and c.archived_at is null))
      order by cat.sort_order, cat.name)
    from public.categories cat
    where p_include_archived or cat.archived_at is null), '[]'::jsonb);
end $$;

-- Archived items only show up for managers who ask for them
create function public.list_items(p_include_archived boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.profiles := private.me();
begin
  return coalesce((
    select jsonb_agg(private.item_json(c) order by c.name)
    from public.components c
    where c.archived_at is null
       or (p_include_archived and private.role_rank(p.role) >= 2)), '[]'::jsonb);
end $$;

-- One item plus the caller's own loan and request, other loans come without names
create function public.get_item(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.profiles := private.me();
  c public.components;
  mine public.borrows;
  req public.borrows;
begin
  select * into c from public.components where code = upper(btrim(p_code));
  if not found or (c.archived_at is not null and private.role_rank(p.role) < 2) then
    perform private.fail('not_found');
  end if;
  select * into mine from public.borrows b where b.component_id = c.id and b.borrower_id = p.id and b.status = 'borrowed';
  select * into req from public.borrows b where b.component_id = c.id and b.borrower_id = p.id and b.status = 'pending';
  return jsonb_build_object(
    'item', private.item_json(c),
    'myLoan', case when mine.id is not null then private.loan_json(mine, false) end,
    'myRequest', case when req.id is not null then private.loan_json(req, false) end,
    'activeLoans', coalesce((
      select jsonb_agg(jsonb_build_object(
        'quantity', b.quantity - b.returned_quantity - b.lost_quantity, 'dueAt', b.due_at) order by b.due_at)
      from public.borrows b where b.component_id = c.id and b.status = 'borrowed'), '[]'::jsonb));
end $$;

-- My stuff

create function public.list_my_loans() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.profiles := private.me();
begin
  return coalesce((
    select jsonb_agg(private.loan_json(b, false)
      order by (b.status in ('pending', 'borrowed')) desc, coalesce(b.closed_at, b.requested_at) desc)
    from public.borrows b where b.borrower_id = p.id), '[]'::jsonb);
end $$;

create function public.list_my_reports() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.profiles := private.me();
begin
  return coalesce((
    select jsonb_agg(private.report_json(r, false) order by r.reported_at desc)
    from public.reports r where r.reported_by = p.id), '[]'::jsonb);
end $$;

create function public.list_notifications(p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.profiles := private.me();
begin
  return jsonb_build_object(
    'unread', (select count(*) from public.notifications n where n.user_id = p.id and n.read_at is null),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', n.id, 'kind', n.kind, 'title', n.title, 'body', n.body, 'link', n.link,
        'createdAt', n.created_at, 'readAt', n.read_at) order by n.created_at desc)
      from (select * from public.notifications n where n.user_id = p.id
            order by n.created_at desc limit least(greatest(p_limit, 1), 200)) n), '[]'::jsonb));
end $$;

-- Null marks everything read
create function public.mark_notifications_read(p_ids uuid[] default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles := private.me();
  n int;
begin
  update public.notifications set read_at = now()
  where user_id = p.id and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  return jsonb_build_object('marked', n);
end $$;

-- Borrowing

create function public.borrow_item(p_code text, p_quantity int, p_due_date date, p_request_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles := private.me();
  prior jsonb := private.replay(p_request_id, 'borrow_item');
  c public.components;
  due timestamptz;
  unit public.device_units;
  b public.borrows;
begin
  if prior is not null then return prior; end if;
  c := private.lock_item(p_code);
  if p_quantity is null or p_quantity < 1 then perform private.fail('invalid_quantity'); end if;
  -- A device loan is always one specific unit
  if c.tracking = 'unit' and p_quantity <> 1 then perform private.fail('invalid_quantity'); end if;
  due := private.due_at(p_due_date);
  if exists (select 1 from public.borrows where component_id = c.id and borrower_id = p.id and status in ('pending', 'borrowed')) then
    perform private.fail('already_borrowing');
  end if;

  if c.requires_approval then
    -- Requests don't touch stock, the manager's approval does
    insert into public.borrows (component_id, borrower_id, quantity, due_at, status)
    values (c.id, p.id, p_quantity, due, 'pending') returning * into b;
    perform private.notify_managers('request_new', 'New borrow request',
      p.full_name || ' asked for ' || p_quantity || ' × ' || c.name || '.', '/admin/orders', 'request:' || b.id);
  else
    if c.available_quantity < p_quantity then
      perform private.fail('insufficient_stock', jsonb_build_object('available', c.available_quantity));
    end if;
    if c.tracking = 'unit' then
      select * into unit from public.device_units
      where component_id = c.id and status = 'available' order by upper(asset_tag) limit 1 for update;
      update public.device_units set status = 'borrowed' where id = unit.id;
    else
      update public.components set available_quantity = available_quantity - p_quantity where id = c.id;
    end if;
    insert into public.borrows (component_id, unit_id, borrower_id, quantity, due_at, status, borrowed_at)
    values (c.id, unit.id, p.id, p_quantity, due, 'borrowed', now()) returning * into b;
    perform private.log_move(c.id, 'borrow', -p_quantity, 0, p_borrow => b.id, p_unit => unit.id);
  end if;

  return private.remember(p_request_id, 'borrow_item', private.loan_json(b, false));
exception when unique_violation then
  -- The open-loan index caught a race the check above missed
  perform private.fail('already_borrowing');
end $$;

create function public.cancel_request(p_borrow_id uuid, p_request_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles := private.me();
  prior jsonb := private.replay(p_request_id, 'cancel_request');
  b public.borrows;
begin
  if prior is not null then return prior; end if;
  select * into b from public.borrows where id = p_borrow_id for update;
  if not found or b.borrower_id <> p.id then perform private.fail('not_found'); end if;
  if b.status <> 'pending' then perform private.fail('wrong_status'); end if;
  update public.borrows set status = 'cancelled', closed_at = now() where id = b.id returning * into b;
  return private.remember(p_request_id, 'cancel_request', private.loan_json(b, false));
end $$;

-- Good returns go back on the shelf, anything else is held for a manager
create function public.return_item(
  p_borrow_id uuid, p_quantity int, p_condition text, p_note text default null, p_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles := private.me();
  prior jsonb := private.replay(p_request_id, 'return_item');
  b public.borrows;
  c public.components;
  outstanding int;
  ret public.returns;
  rep public.reports;
  note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if prior is not null then return prior; end if;
  select * into b from public.borrows where id = p_borrow_id;
  -- Managers can check items in for someone standing at the desk
  if not found or (b.borrower_id <> p.id and private.role_rank(p.role) < 2) then perform private.fail('not_found'); end if;
  select * into c from public.components where id = b.component_id for update;
  select * into b from public.borrows where id = p_borrow_id for update;
  if b.status <> 'borrowed' then perform private.fail('wrong_status'); end if;
  outstanding := b.quantity - b.returned_quantity - b.lost_quantity;
  if p_quantity is null or p_quantity < 1 then perform private.fail('invalid_quantity'); end if;
  if p_quantity > outstanding then perform private.fail('exceeds_outstanding', jsonb_build_object('outstanding', outstanding)); end if;
  if p_condition is null or p_condition not in ('good', 'damaged', 'missing_parts') then
    perform private.fail('invalid_input', jsonb_build_object('field', 'condition'));
  end if;
  if p_condition <> 'good' and note is null then perform private.fail('note_required'); end if;

  insert into public.returns (borrow_id, quantity, condition, note, returned_by)
  values (b.id, p_quantity, p_condition, note, p.id) returning * into ret;
  update public.borrows set
    returned_quantity = returned_quantity + p_quantity,
    status = case when returned_quantity + p_quantity = quantity then 'returned' else status end,
    closed_at = case when returned_quantity + p_quantity = quantity then now() else closed_at end
  where id = b.id returning * into b;

  if p_condition = 'good' then
    if c.tracking = 'unit' then
      update public.device_units set status = 'available' where id = b.unit_id;
    else
      update public.components set available_quantity = available_quantity + p_quantity where id = c.id;
    end if;
    perform private.log_move(c.id, 'return', p_quantity, 0, p_borrow => b.id, p_unit => b.unit_id);
  else
    insert into public.reports (component_id, unit_id, borrow_id, return_id, kind, quantity, held_quantity,
      description, reported_by)
    values (c.id, b.unit_id, b.id, ret.id, p_condition, p_quantity,
      case when c.tracking = 'unit' then 0 else p_quantity end, note, p.id)
    returning * into rep;
    -- A damaged device waits in repair, counted parts wait as held stock
    if c.tracking = 'unit' then
      update public.device_units set status = 'repair' where id = b.unit_id;
    end if;
    perform private.log_move(c.id, 'hold', 0, 0, p_borrow => b.id, p_report => rep.id, p_unit => b.unit_id, p_reason => note);
    perform private.notify_managers('report_new', 'Return needs a check',
      p_quantity || ' × ' || c.name || ' came back ' || replace(p_condition, '_', ' ') || '.', '/admin/reports', 'report:' || rep.id);
  end if;

  return private.remember(p_request_id, 'return_item', jsonb_build_object(
    'loan', private.loan_json(b, false),
    'reportId', rep.id));
end $$;

-- Problems found on the shelf or with a loan, stock stays put until a manager checks
create function public.file_report(
  p_code text, p_kind text, p_description text, p_quantity int default 1,
  p_borrow_id uuid default null, p_asset_tag text default null, p_photo_path text default null,
  p_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles := private.me();
  prior jsonb := private.replay(p_request_id, 'file_report');
  c public.components;
  unit public.device_units;
  b public.borrows;
  rep public.reports;
  descr text := nullif(btrim(coalesce(p_description, '')), '');
begin
  if prior is not null then return prior; end if;
  select * into c from public.components where code = upper(btrim(p_code)) and archived_at is null;
  if not found then perform private.fail('not_found'); end if;
  if p_kind is null or p_kind not in ('damaged', 'missing_parts', 'lost', 'other') then
    perform private.fail('invalid_input', jsonb_build_object('field', 'kind'));
  end if;
  if descr is null then perform private.fail('note_required'); end if;
  if p_quantity is null or p_quantity < 1 then perform private.fail('invalid_quantity'); end if;
  if p_borrow_id is not null then
    select * into b from public.borrows where id = p_borrow_id and component_id = c.id;
    if not found or (b.borrower_id <> p.id and private.role_rank(p.role) < 2) then perform private.fail('not_found'); end if;
  end if;
  if p_asset_tag is not null and btrim(p_asset_tag) <> '' then
    select * into unit from public.device_units where upper(asset_tag) = upper(btrim(p_asset_tag)) and component_id = c.id;
    if not found then perform private.fail('not_found'); end if;
  end if;
  if c.tracking = 'unit' and p_quantity <> 1 then perform private.fail('invalid_quantity'); end if;
  -- Photos must sit in the uploader's own folder
  if p_photo_path is not null and split_part(p_photo_path, '/', 1) <> p.id::text then
    perform private.fail('forbidden');
  end if;

  insert into public.reports (component_id, unit_id, borrow_id, kind, quantity, description, photo_path, reported_by)
  values (c.id, coalesce(unit.id, b.unit_id), b.id, p_kind, p_quantity, descr, p_photo_path, p.id)
  returning * into rep;
  perform private.notify_managers('report_new', 'New problem report',
    p.full_name || ' reported ' || c.name || ': ' || replace(p_kind, '_', ' ') || '.', '/admin/reports', 'report:' || rep.id);
  return private.remember(p_request_id, 'file_report', private.report_json(rep, false));
end $$;

-- Filament

create function public.list_spools(p_include_archived boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.profiles := private.me();
begin
  return coalesce((
    select jsonb_agg(private.spool_json(s) order by s.material, s.color, s.code)
    from public.filament_spools s
    where s.archived_at is null or (p_include_archived and private.role_rank(p.role) >= 2)), '[]'::jsonb);
end $$;

-- Members see usage without other people's names
create function public.get_spool(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.profiles := private.me();
  s public.filament_spools;
  names boolean := private.role_rank(p.role) >= 2;
begin
  select * into s from public.filament_spools where code = upper(btrim(p_code));
  if not found or (s.archived_at is not null and not names) then perform private.fail('not_found'); end if;
  return jsonb_build_object(
    'spool', private.spool_json(s),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'kind', m.kind, 'gramsUsed', m.grams, 'grossAfter', m.gross_after,
        'project', m.project, 'reason', case when names then m.reason end,
        'recordedBy', case when names or m.actor = p.id then m.actor end,
        'recordedByName', case when names or m.actor = p.id then pr.full_name end,
        'mine', m.actor = p.id, 'recordedAt', m.created_at) order by m.created_at desc, m.id desc)
      from (select * from public.spool_movements where spool_id = s.id order by created_at desc, id desc limit 50) m
      left join public.profiles pr on pr.id = m.actor), '[]'::jsonb));
end $$;

create function public.log_filament_usage(p_code text, p_grams numeric, p_project text default null, p_request_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles := private.me();
  prior jsonb := private.replay(p_request_id, 'log_filament_usage');
  s public.filament_spools;
begin
  if prior is not null then return prior; end if;
  select * into s from public.filament_spools where code = upper(btrim(p_code)) and archived_at is null for update;
  if not found then perform private.fail('not_found'); end if;
  if p_grams is null or p_grams <= 0 then perform private.fail('invalid_quantity'); end if;
  if p_grams > s.remaining_grams then
    perform private.fail('exceeds_remaining', jsonb_build_object('remaining', s.remaining_grams));
  end if;
  update public.filament_spools set gross_grams = gross_grams - round(p_grams, 1) where id = s.id returning * into s;
  insert into public.spool_movements (spool_id, kind, grams, gross_before, gross_after, project, actor)
  values (s.id, 'usage', round(p_grams, 1), s.gross_grams + round(p_grams, 1), s.gross_grams,
    nullif(btrim(coalesce(p_project, '')), ''), p.id);
  return private.remember(p_request_id, 'log_filament_usage', private.spool_json(s));
end $$;
