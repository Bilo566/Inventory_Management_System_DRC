-- Test helpers, the other files run in name order after this one
-- They stay in the local database between runs, supabase db reset clears them

create extension if not exists pgtap with schema extensions;
create schema if not exists tests;

-- Makes an account the same way sign-up does, then sets its role
create or replace function tests.create_user(p_email text, p_name text, p_role text default 'member') returns uuid
language plpgsql as $$
declare
  uid uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, created_at, updated_at)
  values (uid, p_email, 'authenticated', 'authenticated', jsonb_build_object('full_name', p_name), now(), now());
  update public.profiles set role = p_role where id = uid;
  return uid;
end $$;

-- Runs one statement as a signed-in user and gives back 'ok' or the error code
create or replace function tests.try_as(p_user uuid, p_sql text) returns text
language plpgsql as $$
declare
  result text := 'ok';
begin
  perform set_config('request.jwt.claims',
    case when p_user is null then '{"role":"anon"}'
         else jsonb_build_object('sub', p_user, 'role', 'authenticated')::text end, true);
  execute case when p_user is null then 'set local role anon' else 'set local role authenticated' end;
  begin
    execute p_sql;
  exception when others then
    result := sqlerrm;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return result;
end $$;

-- Same, but returns the JSON a function call produced and lets errors through
create or replace function tests.json_as(p_user uuid, p_sql text) returns jsonb
language plpgsql as $$
declare
  result jsonb;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  execute 'select (' || p_sql || ')::jsonb' into result;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return result;
exception when others then
  reset role;
  raise;
end $$;

-- Every item obeys available + on loan + held = total
create or replace function tests.broken_items() returns bigint
language sql as $$
  select count(*) from public.components c where not private.stock_ok(c.id) $$;

-- A fresh category and a counted item to play with
create or replace function tests.make_item(p_name text, p_qty int, p_approval boolean default false,
  p_tracking text default 'count') returns text
language plpgsql as $$
declare
  cat uuid;
  c public.components;
begin
  insert into public.categories (name) values ('Test ' || p_name || ' ' || gen_random_uuid()) returning id into cat;
  insert into public.components (name, category_id, tracking, total_quantity, available_quantity, minimum_stock,
    location, requires_approval)
  values (p_name, cat, p_tracking, p_qty, p_qty, 1, 'Test shelf', p_approval) returning * into c;
  return c.code;
end $$;

create or replace function tests.add_unit(p_code text, p_tag text) returns uuid
language sql as $$
  insert into public.device_units (component_id, asset_tag)
  select id, p_tag from public.components where code = p_code returning id $$;

create or replace function tests.available(p_code text) returns int
language sql as $$ select available_quantity from public.components where code = p_code $$;

create or replace function tests.total(p_code text) returns int
language sql as $$ select total_quantity from public.components where code = p_code $$;

create or replace function tests.day(n int) returns date
language sql as $$ select private.club_today() + n $$;

begin;
select plan(1);
select ok(true, 'test helpers are installed');
select * from finish();
rollback;
