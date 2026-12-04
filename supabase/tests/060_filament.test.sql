-- Spools, usage and weigh-ins
begin;
select no_plan();

select set_config('t.m1', tests.create_user('f-m1@test.local', 'Printer')::text, true);
select set_config('t.m2', tests.create_user('f-m2@test.local', 'Other Printer')::text, true);
select set_config('t.mgr', tests.create_user('f-mgr@test.local', 'Spool Keeper', 'manager')::text, true);

select set_config('t.spool', (tests.json_as(current_setting('t.mgr')::uuid,
  format('public.save_spool(%L::jsonb)', jsonb_build_object('brand', 'eSun', 'material', 'PLA', 'color', 'Red',
    'initialWeightGrams', 1000, 'tareGrams', 200, 'location', 'Printer shelf'))) ->> 'code'), true);
select matches(current_setting('t.spool'), '^S-\d{3,}$', 'spools get an S- code');
select is((tests.json_as(current_setting('t.m1')::uuid, format('public.get_spool(%L)', current_setting('t.spool'))) -> 'spool' ->> 'remainingWeightGrams')::numeric,
  1000.0, 'a new spool starts full');
select is((tests.json_as(current_setting('t.m1')::uuid, format('public.get_spool(%L)', current_setting('t.spool'))) -> 'spool' ->> 'status'),
  'available', 'and reads as sealed');
select is(tests.try_as(current_setting('t.m1')::uuid,
  format('select public.save_spool(%L::jsonb)', jsonb_build_object('brand', 'x', 'material', 'PLA', 'color', 'Red', 'initialWeightGrams', 1, 'location', 'y'))),
  'forbidden', 'members cannot add spools');

-- Usage
select is((tests.json_as(current_setting('t.m1')::uuid,
  format('public.log_filament_usage(%L, 42.5, ''Drone arm'')', current_setting('t.spool'))) ->> 'remainingWeightGrams')::numeric,
  957.5, 'a member logs 42.5 g');
select is(tests.try_as(current_setting('t.m1')::uuid, format('select public.log_filament_usage(%L, 0)', current_setting('t.spool'))),
  'invalid_quantity', 'zero grams is refused');
select is(tests.try_as(current_setting('t.m1')::uuid, format('select public.log_filament_usage(%L, 958)', current_setting('t.spool'))),
  'exceeds_remaining', 'cannot use more than is left');
select is((tests.json_as(current_setting('t.m2')::uuid,
  format('public.log_filament_usage(%L, 957.5)', current_setting('t.spool'))) ->> 'status'),
  'empty', 'using exactly what is left empties the spool');

-- History hides other people's names from members
select is((tests.json_as(current_setting('t.m2')::uuid, format('public.get_spool(%L)', current_setting('t.spool'))) -> 'history'
  -> 1 ->> 'recordedByName'), null, 'members do not see who else printed');
select is((tests.json_as(current_setting('t.mgr')::uuid, format('public.get_spool(%L)', current_setting('t.spool'))) -> 'history'
  -> 1 ->> 'recordedByName'), 'Printer', 'managers do');

-- Weigh-in correction
select is(tests.try_as(current_setting('t.m1')::uuid, format('select public.correct_spool_weight(%L, 600, ''scale'')', current_setting('t.spool'))),
  'forbidden', 'members cannot correct weights');
select is(tests.try_as(current_setting('t.mgr')::uuid, format('select public.correct_spool_weight(%L, 600, '''')', current_setting('t.spool'))),
  'note_required', 'corrections need a reason');
select is((tests.json_as(current_setting('t.mgr')::uuid,
  format('public.correct_spool_weight(%L, 600, ''weighed on the scale'')', current_setting('t.spool'))) ->> 'remainingWeightGrams')::numeric,
  400.0, 'a weigh-in sets the new remaining weight');
select is((select kind from public.spool_movements m join public.filament_spools s on s.id = m.spool_id
           where s.code = current_setting('t.spool') order by m.id desc limit 1), 'correction', 'the correction is in the history');

-- Low line
select ok((tests.json_as(current_setting('t.m1')::uuid,
  format('public.log_filament_usage(%L, 310)', current_setting('t.spool'))) ->> 'low')::boolean, '90 g left counts as low');

select * from finish();
rollback;
