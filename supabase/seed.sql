-- Local and dev data only, supabase db reset loads it and supabase db push never does
-- Same records the old src/data/sampleData.ts had, moved to the standard categories
-- Every account's password is drc-dev-pass

-- Lets the local cron job reach the local Edge Function
update public.app_settings set functions_url = 'http://host.docker.internal:54321/functions/v1',
  app_url = 'http://localhost:5173';

-- Accounts, the trigger makes their profiles
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
  extensions.crypt('drc-dev-pass', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.name), now(), now(),
  '', '', '', ''
from (values
  ('a0000000-0000-4000-8000-000000000001'::uuid, 'sara@drc.test', 'Sara Alqahtani'),
  ('a0000000-0000-4000-8000-000000000002'::uuid, 'omar@drc.test', 'Omar Alharbi'),
  ('a0000000-0000-4000-8000-000000000003'::uuid, 'lama@drc.test', 'Lama Alotaibi'),
  ('a0000000-0000-4000-8000-000000000004'::uuid, 'faisal@drc.test', 'Faisal Alshehri')
) as u (id, email, name);

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  'email', now(), now(), now()
from auth.users u where u.email like '%@drc.test';

update public.profiles set role = 'admin' where email = 'sara@drc.test';
update public.profiles set role = 'manager' where email = 'lama@drc.test';

-- Categories, placeholder list until Inventory Logic signs off
insert into public.categories (id, name, sort_order) values
  ('c0000000-0000-4000-8000-000000000001', 'Microcontrollers', 1),
  ('c0000000-0000-4000-8000-000000000002', 'Sensors', 2),
  ('c0000000-0000-4000-8000-000000000003', 'Motors', 3),
  ('c0000000-0000-4000-8000-000000000004', 'ESCs', 4),
  ('c0000000-0000-4000-8000-000000000005', 'Batteries', 5),
  ('c0000000-0000-4000-8000-000000000006', 'Wiring and connectors', 6),
  ('c0000000-0000-4000-8000-000000000007', 'Frames and mechanical parts', 7),
  ('c0000000-0000-4000-8000-000000000008', 'Other electronics', 8),
  ('c0000000-0000-4000-8000-000000000009', 'Cameras & media', 9),
  ('c0000000-0000-4000-8000-000000000010', 'Tools', 10);

-- Items, totals include what's out on loan right now
insert into public.components (id, code, name, category_id, part_number, tracking, total_quantity, available_quantity,
  minimum_stock, location, notes, requires_approval) values
  ('d0000000-0000-4000-8000-000000000001', 'C-001', 'ESP32 development board', 'c0000000-0000-4000-8000-000000000001', 'ESP32-DevKitC', 'count', 12, 10, 3, 'Cabinet A · Bin 2', null, false),
  ('d0000000-0000-4000-8000-000000000002', 'C-002', 'Arduino Uno R3', 'c0000000-0000-4000-8000-000000000001', null, 'count', 5, 5, 2, 'Cabinet A · Bin 1', null, false),
  ('d0000000-0000-4000-8000-000000000003', 'C-003', 'Ultrasonic distance sensor', 'c0000000-0000-4000-8000-000000000002', 'HC-SR04', 'count', 4, 3, 5, 'Cabinet B · Bin 1', 'Works at 5V. Use a voltage divider on the echo pin with ESP32 boards.', false),
  ('d0000000-0000-4000-8000-000000000004', 'C-004', 'GPS module', 'c0000000-0000-4000-8000-000000000002', 'NEO-6M', 'count', 2, 2, 2, 'Cabinet B · Bin 3', null, false),
  ('d0000000-0000-4000-8000-000000000005', 'C-005', 'Jumper wires (40 pack)', 'c0000000-0000-4000-8000-000000000006', null, 'count', 15, 15, 5, 'Drawer C · Tray 4', null, false),
  ('d0000000-0000-4000-8000-000000000006', 'C-006', 'SG90 micro servo', 'c0000000-0000-4000-8000-000000000003', 'SG90', 'count', 4, 0, 4, 'Drawer D · Tray 1', null, false),
  ('d0000000-0000-4000-8000-000000000007', 'C-007', 'Propellers 5045 (pair)', 'c0000000-0000-4000-8000-000000000007', '5045', 'count', 24, 24, 10, 'Shelf E · Box 2', null, false),
  ('d0000000-0000-4000-8000-000000000008', 'C-008', 'LiPo battery 3S 2200 mAh', 'c0000000-0000-4000-8000-000000000005', null, 'count', 6, 6, 2, 'Fireproof cabinet · Shelf 1', 'Charge in the LiPo bag only. Return at storage voltage.', true),
  ('d0000000-0000-4000-8000-000000000009', 'D-001', 'Action camera', 'c0000000-0000-4000-8000-000000000009', null, 'unit', 0, 0, 0, 'Locker F · Slot 1', null, true),
  ('d0000000-0000-4000-8000-000000000010', 'D-002', 'Camera tripod', 'c0000000-0000-4000-8000-000000000009', null, 'unit', 0, 0, 0, 'Locker F · Slot 3', null, false),
  ('d0000000-0000-4000-8000-000000000011', 'D-003', 'Bench power supply', 'c0000000-0000-4000-8000-000000000010', null, 'unit', 0, 0, 0, 'Workbench 2', null, true);
select setval('private.count_item_code_seq', 8), setval('private.unit_item_code_seq', 3);

-- Units, the trigger fills in the device items' counts
insert into public.device_units (id, component_id, asset_tag, serial_number, status) values
  ('e0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000009', 'CAM-01', null, 'available'),
  ('e0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000009', 'CAM-02', null, 'borrowed'),
  ('e0000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000009', 'CAM-03', null, 'repair'),
  ('e0000000-0000-4000-8000-000000000004', 'd0000000-0000-4000-8000-000000000010', 'TRI-01', null, 'available'),
  ('e0000000-0000-4000-8000-000000000005', 'd0000000-0000-4000-8000-000000000010', 'TRI-02', null, 'available'),
  ('e0000000-0000-4000-8000-000000000006', 'd0000000-0000-4000-8000-000000000011', 'PSU-01', 'BPS-30V-5521', 'available'),
  ('e0000000-0000-4000-8000-000000000007', 'd0000000-0000-4000-8000-000000000010', 'TRI-03', null, 'lost');

-- Loans and requests, dates move with today so overdue and due-soon always show
insert into public.borrows (id, component_id, unit_id, borrower_id, quantity, returned_quantity, status,
  requested_at, borrowed_at, due_at, closed_at, decided_by, decision_note)
select b.id, b.component_id, b.unit_id, b.borrower_id, b.quantity, b.returned_quantity, b.status,
  now() + b.req_days * interval '1 day',
  case when b.status in ('borrowed', 'returned') then now() + b.req_days * interval '1 day' end,
  ((current_date + b.due_days) + time '17:00') at time zone 'Asia/Riyadh',
  case when b.status in ('returned', 'rejected') then now() + b.closed_days * interval '1 day' end,
  b.decided_by, b.note
from (values
  ('b0000000-0000-4000-8000-000000000001'::uuid, 'd0000000-0000-4000-8000-000000000001'::uuid, null::uuid, 'a0000000-0000-4000-8000-000000000001'::uuid, 2, 0, 'borrowed', -2, 5, null::int, null::uuid, null),
  ('b0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000003', null, 'a0000000-0000-4000-8000-000000000002', 1, 0, 'borrowed', -9, -2, null, null, null),
  ('b0000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000009', 'e0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000003', 1, 0, 'borrowed', -1, 3, null, 'a0000000-0000-4000-8000-000000000001', null),
  ('b0000000-0000-4000-8000-000000000004', 'd0000000-0000-4000-8000-000000000006', null, 'a0000000-0000-4000-8000-000000000004', 4, 0, 'borrowed', -6, 1, null, null, null),
  ('b0000000-0000-4000-8000-000000000005', 'd0000000-0000-4000-8000-000000000008', null, 'a0000000-0000-4000-8000-000000000004', 1, 0, 'pending', 0, 4, null, null, null),
  ('b0000000-0000-4000-8000-000000000006', 'd0000000-0000-4000-8000-000000000010', 'e0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000002', 1, 1, 'returned', -14, -7, -8, null, null),
  ('b0000000-0000-4000-8000-000000000007', 'd0000000-0000-4000-8000-000000000011', null, 'a0000000-0000-4000-8000-000000000001', 1, 0, 'pending', 0, 2, null, null, null),
  ('b0000000-0000-4000-8000-000000000008', 'd0000000-0000-4000-8000-000000000002', null, 'a0000000-0000-4000-8000-000000000001', 1, 1, 'returned', -20, -13, -14, null, null),
  ('b0000000-0000-4000-8000-000000000009', 'd0000000-0000-4000-8000-000000000008', null, 'a0000000-0000-4000-8000-000000000001', 2, 0, 'rejected', -10, -6, -9, 'a0000000-0000-4000-8000-000000000003', 'Two at once is too many, ask for one')
) as b (id, component_id, unit_id, borrower_id, quantity, returned_quantity, status, req_days, due_days, closed_days, decided_by, note);

insert into public.returns (borrow_id, quantity, condition, returned_by, returned_at) values
  ('b0000000-0000-4000-8000-000000000006', 1, 'good', 'a0000000-0000-4000-8000-000000000002', now() - interval '8 days'),
  ('b0000000-0000-4000-8000-000000000008', 1, 'good', 'a0000000-0000-4000-8000-000000000001', now() - interval '14 days');

-- One open report so the queue isn't empty
insert into public.reports (component_id, unit_id, kind, quantity, description, reported_by, reported_at) values
  ('d0000000-0000-4000-8000-000000000009', 'e0000000-0000-4000-8000-000000000003', 'damaged', 1,
   'Lens is scratched, the picture has a smudge in the corner.', 'a0000000-0000-4000-8000-000000000003', now() - interval '2 days');

-- The count that found 3 jumper packs missing
insert into public.stock_counts (component_id, expected, counted, note, counted_by, counted_at) values
  ('d0000000-0000-4000-8000-000000000005', 18, 15, 'Three packs not on the tray', 'a0000000-0000-4000-8000-000000000003', now() - interval '4 days'),
  ('d0000000-0000-4000-8000-000000000003', 4, 3, null, 'a0000000-0000-4000-8000-000000000003', now() - interval '4 days'),
  ('d0000000-0000-4000-8000-000000000001', 10, 10, null, 'a0000000-0000-4000-8000-000000000003', now() - interval '4 days');

-- Ledger starting points so the history page isn't blank
insert into public.stock_movements (component_id, kind, delta_available, delta_total, actor, reason, created_at)
select c.id, 'create', c.total_quantity, c.total_quantity, 'a0000000-0000-4000-8000-000000000003', 'Opening stock', now() - interval '30 days'
from public.components c where c.tracking = 'count';

-- Filament, gross = what's left + the empty spool
insert into public.filament_spools (code, brand, material, color, diameter_mm, net_initial_grams, tare_grams, gross_grams,
  low_threshold_grams, location, notes) values
  ('S-001', 'eSun', 'PLA', 'Black', 1.75, 1000, 250, 870, 100, 'Printer shelf · Top', null),
  ('S-002', 'Polymaker', 'PETG', 'White', 1.75, 1000, 250, 390, 150, 'Printer shelf · Top', 'Dry for 4 hours before printing'),
  ('S-003', 'eSun', 'PLA', 'Blue', 1.75, 1000, 250, 250, 100, 'Printer shelf · Bottom', null);
select setval('private.spool_code_seq', 3);

insert into public.spool_movements (spool_id, kind, grams, gross_before, gross_after, project, actor, created_at)
select s.id, m.kind, m.grams, m.before, m.after, m.project, m.actor, now() + m.days * interval '1 day'
from (values
  ('S-001', 'usage', 42, 912, 870, 'Drone arm v3', 'a0000000-0000-4000-8000-000000000003'::uuid, -1),
  ('S-002', 'usage', 85, 475, 390, 'Camera mount', 'a0000000-0000-4000-8000-000000000002'::uuid, -3)
) as m (code, kind, grams, before, after, project, actor, days)
join public.filament_spools s on s.code = m.code;

-- A few notifications so the bell has something to show
insert into public.notifications (user_id, kind, title, body, link, dedupe_key, created_at) values
  ('a0000000-0000-4000-8000-000000000002', 'overdue', 'Return overdue',
   '1 × Ultrasonic distance sensor was due 2 days ago. Please bring it back to Cabinet B · Bin 1.', '/items/C-003', 'seed:overdue:1', now() - interval '1 day'),
  ('a0000000-0000-4000-8000-000000000003', 'request_new', 'New borrow request',
   'Faisal Alshehri asked for 1 × LiPo battery 3S 2200 mAh.', '/admin/orders', 'seed:request:1', now() - interval '2 hours'),
  ('a0000000-0000-4000-8000-000000000001', 'request_rejected', 'Request not approved',
   'Your request for 2 × LiPo battery 3S 2200 mAh was not approved: Two at once is too many, ask for one.', '/items/C-008', 'seed:rejected:1', now() - interval '9 days');
