-- Who can upload and read images
begin;
select no_plan();

select set_config('t.m1', tests.create_user('st-m1@test.local', 'Uploader')::text, true);
select set_config('t.m2', tests.create_user('st-m2@test.local', 'Snooper')::text, true);
select set_config('t.mgr', tests.create_user('st-mgr@test.local', 'Image Keeper', 'manager')::text, true);

select is((select public from storage.buckets where id = 'item-images'), true, 'item images are public');
select is((select public from storage.buckets where id = 'report-photos'), false, 'report photos are private');
select is((select file_size_limit from storage.buckets where id = 'item-images'), 2097152::bigint, 'item images cap at 2 MB');
select is((select file_size_limit from storage.buckets where id = 'report-photos'), 5242880::bigint, 'report photos cap at 5 MB');

-- Item images
select is(tests.try_as(current_setting('t.m1')::uuid,
  'insert into storage.objects (bucket_id, name) values (''item-images'', ''x.jpg'')'),
  'new row violates row-level security policy for table "objects"', 'members cannot upload item images');
select is(tests.try_as(current_setting('t.mgr')::uuid,
  'insert into storage.objects (bucket_id, name) values (''item-images'', ''x.jpg'')'),
  'ok', 'managers upload item images');

-- Report photos
select is(tests.try_as(current_setting('t.m1')::uuid,
  format('insert into storage.objects (bucket_id, name) values (''report-photos'', %L)', current_setting('t.m1') || '/a.jpg')),
  'ok', 'members upload into their own folder');
select is(tests.try_as(current_setting('t.m1')::uuid,
  format('insert into storage.objects (bucket_id, name) values (''report-photos'', %L)', current_setting('t.m2') || '/b.jpg')),
  'new row violates row-level security policy for table "objects"', 'but not into someone else''s');

create temp table seen (who text, n bigint) on commit drop;
grant insert on seen to authenticated;
select is(tests.try_as(current_setting('t.m2')::uuid,
  'insert into seen select ''m2'', count(*) from storage.objects where bucket_id = ''report-photos'''),
  'ok', 'a member can look in the bucket');
select is(tests.try_as(current_setting('t.mgr')::uuid,
  'insert into seen select ''mgr'', count(*) from storage.objects where bucket_id = ''report-photos'''),
  'ok', 'a manager can look in the bucket');
select is((select n from seen where who = 'm2'), 0::bigint, 'other members cannot see the photo');
select is((select n from seen where who = 'mgr'), 1::bigint, 'managers can');

select * from finish();
rollback;
