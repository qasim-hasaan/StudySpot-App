-- StudySpot demo data: made-up hours, directions and extra spaces so every page has content.
-- Run in Supabase > SQL Editor AFTER 05_bookings_and_staff.sql. Safe to re-run.
-- Photos are free Unsplash License images (credits in README.md).

alter table public.study_spaces add column if not exists directions text;

-- Seeding is not staff activity: keep it out of the activity log.
alter table public.study_spaces disable trigger study_spaces_audit;

-- 1. Bring back any of the eight seeded spaces that were deleted, and add four more.
insert into public.study_spaces (name, type, location, total_seats, open_seats, has_wifi, has_outlets)
select v.* from (values
  ('Science Commons',              'group', 'Science Building, Level 3',   36, 18, true,  true),
  ('Night Study Room',             'quiet', 'Main Library, Basement',      25, 14, true,  true),
  ('Law Library Carrels',          'quiet', 'Law Building, Level 4',       28, 11, true,  true),
  ('Medical Library Study Pods',   'quiet', 'Health Sciences Library, Level 1', 16, 3, true, true),
  ('Language Centre Group Rooms',  'group', 'Humanities Block C, Level 1', 24, 15, true,  false),
  ('Postgraduate Lounge',          'group', 'Graduate School, Level 2',    18, 7,  true,  true)
) as v(name, type, location, total_seats, open_seats, has_wifi, has_outlets)
where not exists (select 1 from public.study_spaces s where s.name = v.name);

-- 2. Details for every demo space.
update public.study_spaces s set
  image_url      = 'https://images.unsplash.com/photo-' || v.img,
  open_time      = v.opens::time,
  close_time     = v.closes::time,
  has_whiteboard = v.wb,
  is_accessible  = v.step_free,
  description    = v.descr,
  directions     = v.dir
from (values
  ('Main Library Silent Hall',     '1564910443496-5fd2d76b47fa', '08:00', '23:00', false, true,  'Bright reading hall with a full-height glass wall and long rows of desks. Silent study only, and every desk has a lamp.', 'Take the main stairs or lift to Level 2 and turn left past the issue desk. Lift from the ground-floor lobby.'),
  ('Main Library Reading Room',    '1600420870295-5e00aac0be39', '08:00', '22:00', false, true,  'Light, open reading room between the stacks. Quiet study with reference books close at hand.', 'Ground entrance, then straight ahead through the security gates. The room is on your right after the catalogue computers.'),
  ('Arts Quiet Corner',            '1762857995550-1fc51c8fbf2d', '09:00', '19:00', false, false, 'A few lamp-lit desks by tall windows, good for a focused hour between seminars.', 'Arts Building, Level 2, at the end of the east corridor next to Seminar Room 2.14. Stairs only.'),
  ('Night Study Room',             '1769092992364-3d17d2057c1b', '16:00', '23:30', false, true,  'Lamp-lit desks for late-night revision. Card access after 20:00.', 'Main Library basement. Use the side entrance on Library Walk after 20:00 and tap your student card.'),
  ('Engineering Study Lounge',     '1770816307817-2fa6131e3a9b', '08:00', '21:00', true,  true,  'Long tables for project teams, with room to spread out drawings and laptops. Talking is fine.', 'Block B ground floor, through the doors opposite the workshop. Step-free from the car park entrance.'),
  ('Business School Atrium',       '1746862373852-dd6f6f9a0973', '07:30', '22:00', false, true,  'Glass-roofed atrium with lots of daylight and a cafe counter. Talking is fine.', 'Business Building main entrance. The atrium is the open space past reception; the cafe closes at 17:00.'),
  ('Student Centre Co-work Space', '1553028826-f4804a6dba3b',    '09:00', '23:00', true,  true,  'Shared tables and two whiteboard walls for group work, right above the food court.', 'Student Centre, Level 2. Take the escalator from the food court and head toward the Students'' Union office.'),
  ('Science Commons',              '1564981797816-1043664bf78d', '08:00', '22:00', true,  true,  'Round tables by a glass wall overlooking the trees. Popular with lab groups writing up reports.', 'Science Building, Level 3. Lift from the atrium, then follow signs for the Commons past the chemistry labs.'),
  ('Law Library Carrels',          '1777734584066-ee6ed16a0b0e', '08:30', '22:00', false, true,  'Single-person carrels with high dividers and a shelf for case books. Silent study.', 'Law Building, Level 4. Lift from the foyer, then through the library gates and past the reference desk.'),
  ('Medical Library Study Pods',   '1600420870295-5e00aac0be39', '07:00', '23:00', false, true,  'Small enclosed pods for one or two people, close to the anatomy collection.', 'Health Sciences Library ground floor, behind the self-service kiosks. Step-free from the hospital link bridge.'),
  ('Language Centre Group Rooms',  '1564981797816-1043664bf78d', '09:00', '18:00', true,  false, 'Bookable rooms for conversation practice and group presentations. Talking is encouraged.', 'Humanities Block C, Level 1, opposite the language lab. Stairs only from the courtyard entrance.'),
  ('Postgraduate Lounge',          '1746862373852-dd6f6f9a0973', '08:00', '20:00', true,  true,  'Sofas, shared tables and a kitchenette for research students. Talking is fine.', 'Graduate School, Level 2. Tap your postgraduate card at the door at the top of the stairs.')
) as v(name, img, opens, closes, wb, step_free, descr, dir)
where s.name = v.name;

-- 3. Fresh seat counts so the list does not look weeks old (also refreshes last_updated).
update public.study_spaces set open_seats = least(total_seats, v.free)
from (values
  ('Main Library Silent Hall', 22), ('Main Library Reading Room', 9), ('Arts Quiet Corner', 4),
  ('Night Study Room', 17), ('Engineering Study Lounge', 6), ('Business School Atrium', 28),
  ('Student Centre Co-work Space', 0), ('Science Commons', 13), ('Law Library Carrels', 11),
  ('Medical Library Study Pods', 2), ('Language Centre Group Rooms', 15), ('Postgraduate Lounge', 7)
) as v(name, free)
where study_spaces.name = v.name;

-- 4. A little staff activity history for the Staff portal (only when the log is nearly empty).
insert into public.space_audit (space_name, actor, summary, created_at)
select v.* from (values
  ('Student Centre Co-work Space', 'library.desk@campus.edu', 'Open seats 6 to 0',                   now() - interval '25 minutes'),
  ('Medical Library Study Pods',   'health.library@campus.edu', 'Open seats 5 to 2',                 now() - interval '50 minutes'),
  ('Business School Atrium',       'library.desk@campus.edu', 'Open seats 19 to 28',                 now() - interval '2 hours'),
  ('Language Centre Group Rooms',  'facilities@campus.edu',   'Reopened for students',               now() - interval '5 hours'),
  ('Language Centre Group Rooms',  'facilities@campus.edu',   'Closed: projector repair in room C1.04', now() - interval '1 day'),
  ('Law Library Carrels',          'library.desk@campus.edu', 'Added with 28 seats',                 now() - interval '3 days')
) as v(space_name, actor, summary, created_at)
where (select count(*) from public.space_audit) < 15;

alter table public.study_spaces enable trigger study_spaces_audit;

-- Check: every space now has hours, a photo and directions.
select name, open_time, close_time, open_seats, total_seats, directions is not null as has_directions
from public.study_spaces order by name;
