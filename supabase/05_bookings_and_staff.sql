-- StudySpot: space details, bookings and staff activity log.
-- Run in Supabase > SQL Editor after schema.sql, 02_demo_features.sql and 04_separate_roles.sql.
-- Safe to re-run.

-- 1. More detail on each study space ------------------------------------------------
alter table public.study_spaces
  add column if not exists description   text,
  add column if not exists directions    text,
  add column if not exists image_url     text,
  add column if not exists open_time     time    not null default '07:00',
  add column if not exists close_time    time    not null default '23:00',
  add column if not exists is_active     boolean not null default true,
  add column if not exists inactive_note text,
  add column if not exists has_whiteboard boolean not null default false,
  add column if not exists is_accessible  boolean not null default false;

-- Photos: free Unsplash License images, replacing the earlier uploads for the six demo spaces
-- (the old files stay in Storage). Descriptions are only filled where none is set.
update public.study_spaces s set
  image_url   = v.img,
  description = coalesce(s.description, v.descr)
from (values
  ('Main Library Silent Hall',     'https://images.unsplash.com/photo-1564910443496-5fd2d76b47fa', 'Bright reading hall with a full-height glass wall and long rows of desks. Silent study only.'),
  ('Main Library Reading Room',    'https://images.unsplash.com/photo-1600420870295-5e00aac0be39', 'Light, open reading room between the stacks. Quiet study.'),
  ('Arts Quiet Corner',            'https://images.unsplash.com/photo-1762857995550-1fc51c8fbf2d', 'A few lamp-lit desks by tall windows, good for a focused hour.'),
  ('Engineering Study Lounge',     'https://images.unsplash.com/photo-1770816307817-2fa6131e3a9b', 'Long tables for project teams, with space to spread out. Talking is fine.'),
  ('Business School Atrium',       'https://images.unsplash.com/photo-1746862373852-dd6f6f9a0973', 'Glass-roofed atrium with lots of daylight. Talking is fine.'),
  ('Student Centre Co-work Space', 'https://images.unsplash.com/photo-1553028826-f4804a6dba3b', 'Shared tables for group work in the Student Centre.'),
  ('Science Commons',              'https://images.unsplash.com/photo-1564981797816-1043664bf78d', 'Round tables by a glass wall overlooking the trees.'),
  ('Night Study Room',             'https://images.unsplash.com/photo-1769092992364-3d17d2057c1b', 'Lamp-lit desks for late-night revision.')
) as v(name, img, descr)
where s.name = v.name;

-- Admin "is active" toggle and detail edits also refresh last_updated (existing trigger).

-- 2. Bookings ------------------------------------------------------------------------
create table if not exists public.bookings (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  space_id   uuid not null references public.study_spaces(id) on delete cascade,
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  status     text not null default 'confirmed' check (status in ('confirmed','cancelled')),
  created_at timestamptz not null default now(),
  constraint booking_length check (ends_at = starts_at + interval '90 minutes')
);
-- One confirmed booking per student per time slot, anywhere on campus.
create unique index if not exists bookings_one_per_slot
  on public.bookings (user_id, starts_at) where status = 'confirmed';
create index if not exists bookings_space_slot on public.bookings (space_id, starts_at) where status = 'confirmed';

alter table public.bookings enable row level security;
drop policy if exists "read own bookings" on public.bookings;
drop policy if exists "admins read bookings" on public.bookings;
drop policy if exists "create own bookings" on public.bookings;
drop policy if exists "cancel own future bookings" on public.bookings;
create policy "read own bookings" on public.bookings for select using (auth.uid() = user_id);
create policy "admins read bookings" on public.bookings for select using (public.is_admin());
create policy "create own bookings" on public.bookings for insert with check (auth.uid() = user_id and status = 'confirmed');
create policy "cancel own future bookings" on public.bookings for update
  using (auth.uid() = user_id and starts_at > now())
  with check (auth.uid() = user_id and status = 'cancelled');

-- Server-side booking rules: the space must be active, the slot not in the past or more than
-- 3 days ahead, and not already full.
create or replace function public.check_booking() returns trigger
language plpgsql security definer set search_path = public as $$
declare cap int; active boolean; taken int;
begin
  if new.status <> 'confirmed' then return new; end if;
  select total_seats, is_active into cap, active from study_spaces where id = new.space_id;
  if not coalesce(active, false) then raise exception 'This space is closed for bookings right now.'; end if;
  if new.starts_at < now() - interval '15 minutes' then raise exception 'That time slot has already started.'; end if;
  if new.starts_at > now() + interval '3 days' then raise exception 'You can book up to 3 days ahead.'; end if;
  select count(*) into taken from bookings
    where space_id = new.space_id and starts_at = new.starts_at and status = 'confirmed' and id <> new.id;
  if taken >= cap then raise exception 'That time slot is fully booked. Pick another slot.'; end if;
  return new;
end $$;
drop trigger if exists bookings_check on public.bookings;
create trigger bookings_check before insert on public.bookings
  for each row execute function public.check_booking();

-- How many seats are booked per slot, without exposing who booked them.
create or replace function public.slot_counts(p_space uuid, p_from timestamptz, p_to timestamptz)
returns table (starts_at timestamptz, booked int)
language sql stable security definer set search_path = public as $$
  select b.starts_at, count(*)::int from bookings b
  where b.space_id = p_space and b.status = 'confirmed' and b.starts_at >= p_from and b.starts_at < p_to
  group by b.starts_at;
$$;
grant execute on function public.slot_counts(uuid, timestamptz, timestamptz) to anon, authenticated;

-- 3. Staff activity log ----------------------------------------------------------------
create table if not exists public.space_audit (
  id         bigint generated always as identity primary key,
  space_id   uuid,
  space_name text not null,
  actor      text,
  summary    text not null,
  created_at timestamptz not null default now()
);
alter table public.space_audit enable row level security;
drop policy if exists "admins read audit" on public.space_audit;
create policy "admins read audit" on public.space_audit for select using (public.is_admin());

create or replace function public.log_space_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text := (select email from profiles where id = auth.uid());
        what text;
begin
  if tg_op = 'INSERT' then what := 'Added with ' || new.total_seats || ' seats';
  elsif tg_op = 'DELETE' then what := 'Deleted';
  elsif new.is_active is distinct from old.is_active then
    what := case when new.is_active then 'Reopened for students' else 'Closed: ' || coalesce(nullif(new.inactive_note, ''), 'no reason given') end;
  elsif new.open_seats is distinct from old.open_seats then
    what := 'Open seats ' || old.open_seats || ' to ' || new.open_seats;
  else what := 'Details edited';
  end if;
  insert into space_audit (space_id, space_name, actor, summary)
  values (coalesce(new.id, old.id), coalesce(new.name, old.name), who, what);
  return coalesce(new, old);
end $$;
drop trigger if exists study_spaces_audit on public.study_spaces;
create trigger study_spaces_audit after insert or update or delete on public.study_spaces
  for each row execute function public.log_space_change();
