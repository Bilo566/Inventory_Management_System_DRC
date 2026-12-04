-- API for admins only

create function public.list_members() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('admin');
  return coalesce((
    select jsonb_agg(private.member_json(p) || jsonb_build_object(
      'openLoans', (select count(*) from public.borrows b where b.borrower_id = p.id and b.status = 'borrowed'))
      order by p.is_active desc, p.full_name)
    from public.profiles p), '[]'::jsonb);
end $$;

-- The club can't end up without an active admin
create function private.guard_last_admin(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profiles where id = p_user and role = 'admin' and is_active)
     and (select count(*) from public.profiles where role = 'admin' and is_active) <= 1 then
    perform private.fail('last_admin');
  end if;
end $$;

create function public.set_role(p_user uuid, p_role text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_role('admin');
  target public.profiles;
begin
  if p_role is null or p_role not in ('member', 'manager', 'admin') then
    perform private.fail('invalid_input', '{"field":"role"}');
  end if;
  -- Serialise admin changes so two admins can't demote each other at once
  perform 1 from public.profiles where role = 'admin' for update;
  select * into target from public.profiles where id = p_user for update;
  if not found then perform private.fail('not_found'); end if;
  if p_role <> 'admin' then perform private.guard_last_admin(p_user); end if;
  update public.profiles set role = p_role where id = p_user returning * into target;
  return private.member_json(target);
end $$;

create function public.set_active(p_user uuid, p_active boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_role('admin');
  target public.profiles;
begin
  if p_active is null then perform private.fail('invalid_input', '{"field":"active"}'); end if;
  perform 1 from public.profiles where role = 'admin' for update;
  select * into target from public.profiles where id = p_user for update;
  if not found then perform private.fail('not_found'); end if;
  if not p_active then perform private.guard_last_admin(p_user); end if;
  update public.profiles set is_active = p_active where id = p_user returning * into target;
  return private.member_json(target);
end $$;

-- Newest first, p_before pages back through older rows
create function public.list_audit_log(p_limit int default 100, p_before bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_role('admin');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', a.id, 'actorName', pr.full_name, 'action', a.action, 'table', a.table_name,
      'rowId', a.row_id, 'before', a.before, 'after', a.after, 'at', a.at) order by a.id desc)
    from (select * from public.audit_log
          where p_before is null or id < p_before
          order by id desc limit least(greatest(p_limit, 1), 500)) a
    left join public.profiles pr on pr.id = a.actor), '[]'::jsonb);
end $$;

-- Only for mistakes, anything with history gets archived instead
create function public.delete_item(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_role('admin');
  c public.components;
begin
  select * into c from public.components where code = upper(btrim(p_code)) for update;
  if not found then perform private.fail('not_found'); end if;
  if exists (select 1 from public.borrows where component_id = c.id)
     or exists (select 1 from public.reports where component_id = c.id)
     or exists (select 1 from public.stock_counts where component_id = c.id)
     or exists (select 1 from public.stock_movements where component_id = c.id and kind <> 'create') then
    perform private.fail('has_history');
  end if;
  delete from public.components where id = c.id;
  return jsonb_build_object('deleted', c.code);
end $$;
