-- Locks the database down to the RPC functions
-- Supabase hands new tables and functions to the API roles by default, this takes that back

-- Tables: no direct access from the browser at all
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;

-- RLS on everything anyway, in case someone grants a table later by mistake
alter table public.app_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.components enable row level security;
alter table public.device_units enable row level security;
alter table public.borrows enable row level security;
alter table public.returns enable row level security;
alter table public.reports enable row level security;
alter table public.stock_counts enable row level security;
alter table public.stock_movements enable row level security;
alter table public.filament_spools enable row level security;
alter table public.spool_movements enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_log enable row level security;
alter table public.request_log enable row level security;

-- Backstop read policies that match the API's rules, no write policies on purpose
create policy "members read own profile, managers read all" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.has_role('manager')));
create policy "members read the catalog" on public.categories for select to authenticated
  using ((select private.has_role('member')));
create policy "members read the catalog" on public.components for select to authenticated
  using ((select private.has_role('member')) and (archived_at is null or (select private.has_role('manager'))));
create policy "managers read units" on public.device_units for select to authenticated
  using ((select private.has_role('manager')));
create policy "members read own loans, managers read all" on public.borrows for select to authenticated
  using (borrower_id = (select auth.uid()) or (select private.has_role('manager')));
create policy "members read own returns, managers read all" on public.returns for select to authenticated
  using (returned_by = (select auth.uid()) or (select private.has_role('manager')));
create policy "members read own reports, managers read all" on public.reports for select to authenticated
  using (reported_by = (select auth.uid()) or (select private.has_role('manager')));
create policy "managers read counts" on public.stock_counts for select to authenticated
  using ((select private.has_role('manager')));
create policy "managers read the ledger" on public.stock_movements for select to authenticated
  using ((select private.has_role('manager')));
create policy "members read spools" on public.filament_spools for select to authenticated
  using ((select private.has_role('member')) and (archived_at is null or (select private.has_role('manager'))));
create policy "managers read spool history" on public.spool_movements for select to authenticated
  using ((select private.has_role('manager')) or actor = (select auth.uid()));
create policy "members read own notifications" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy "admins read the audit log" on public.audit_log for select to authenticated
  using ((select private.has_role('admin')));

-- Functions: helpers stay private, the API goes to signed-in users only
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;
revoke execute on all functions in schema private from public, anon, authenticated;
-- Policies run as the caller, so this one has to be callable
grant execute on function private.has_role(text) to anon, authenticated, service_role;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.get_me(), public.update_my_profile(text),
  public.list_categories(boolean), public.list_items(boolean), public.get_item(text),
  public.list_my_loans(), public.list_my_reports(),
  public.list_notifications(int), public.mark_notifications_read(uuid[]),
  public.borrow_item(text, int, date, uuid), public.cancel_request(uuid, uuid),
  public.return_item(uuid, int, text, text, uuid),
  public.file_report(text, text, text, int, uuid, text, text, uuid),
  public.list_spools(boolean), public.get_spool(text), public.log_filament_usage(text, numeric, text, uuid),
  public.list_requests(), public.approve_request(uuid, date, uuid), public.reject_request(uuid, text, uuid),
  public.list_loans(text), public.extend_loan(uuid, date), public.mark_loan_lost(uuid, text, uuid),
  public.list_reports(text), public.resolve_report(uuid, text, text, uuid),
  public.record_stock_count(text, int, text, uuid), public.adjust_stock(text, int, text, uuid),
  public.list_stock_counts(text, int), public.list_movements(text, int), public.dashboard_stats(int),
  public.save_item(jsonb), public.archive_item(text, boolean), public.list_units(text),
  public.save_unit(jsonb), public.set_unit_status(uuid, text, text),
  public.save_spool(jsonb), public.archive_spool(text, boolean), public.correct_spool_weight(text, numeric, text, uuid),
  public.save_category(jsonb), public.archive_category(uuid, boolean),
  public.list_members(), public.set_role(uuid, text), public.set_active(uuid, boolean),
  public.list_audit_log(int, bigint), public.delete_item(text)
to authenticated;

-- Storage

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('item-images', 'item-images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('report-photos', 'report-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "item images are public" on storage.objects for select
  using (bucket_id = 'item-images');
create policy "managers upload item images" on storage.objects for insert to authenticated
  with check (bucket_id = 'item-images' and (select private.has_role('manager')));
create policy "managers change item images" on storage.objects for update to authenticated
  using (bucket_id = 'item-images' and (select private.has_role('manager')));
create policy "managers delete item images" on storage.objects for delete to authenticated
  using (bucket_id = 'item-images' and (select private.has_role('manager')));

-- Report photos go in a folder named after the uploader's id
create policy "members upload report photos to their folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'report-photos' and (select private.has_role('member'))
    and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "uploader and managers see report photos" on storage.objects for select to authenticated
  using (bucket_id = 'report-photos'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.has_role('manager'))));
create policy "managers delete report photos" on storage.objects for delete to authenticated
  using (bucket_id = 'report-photos' and (select private.has_role('manager')));
