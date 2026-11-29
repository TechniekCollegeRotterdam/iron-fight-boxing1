-- IRON FIGHT: voer dit uit in een NIEUW Supabase-project.
-- 1. Trainingsrooster: alleen lezen voor bezoekers en leden.
create table if not exists public.training_sessions (
  id bigint generated always as identity primary key,
  day text not null check (day in ('Maandag','Dinsdag','Woensdag','Donderdag','Vrijdag','Zaterdag','Zondag')),
  day_order smallint not null check (day_order between 1 and 7),
  start_time time not null,
  end_time time not null check (end_time > start_time),
  style text not null check (style in ('Boksen','Kickboksen','Thaiboksen')),
  trainer text not null check (char_length(btrim(trainer)) between 1 and 100),
  unique (day, start_time, style)
);

-- 2. Proeflesaanvragen: database controleert ook verzoeken buiten de website.
create table if not exists public.trial_requests (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(btrim(full_name)) between 2 and 100),
  email text not null check (char_length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  training text not null check (training in ('Boksen','Kickboksen','Thaiboksen')),
  created_at timestamptz not null default now()
);

-- 3. RLS en minimale databaseprivileges.
alter table public.training_sessions enable row level security;
alter table public.trial_requests enable row level security;
revoke all on public.training_sessions from public, anon, authenticated;
revoke all on public.trial_requests from public, anon, authenticated;
grant select on public.training_sessions to anon, authenticated;
grant insert (full_name, email, training) on public.trial_requests to anon, authenticated;

drop policy if exists "Read training sessions" on public.training_sessions;
create policy "Read training sessions" on public.training_sessions
  for select to anon, authenticated using (true);

drop policy if exists "Submit trial request" on public.trial_requests;
create policy "Submit trial request" on public.trial_requests
  for insert to anon, authenticated with check (true);

-- Geen SELECT, UPDATE of DELETE policy voor proeflesaanvragen.
-- Beheerder bekijkt aanvragen via het Supabase Dashboard.

-- 4. Fictieve trainingsdata uit de wireframes.
insert into public.training_sessions (day, day_order, start_time, end_time, style, trainer)
values
  ('Maandag', 1, '18:00', '19:00', 'Boksen', 'Trainer 1'),
  ('Dinsdag', 2, '19:00', '20:00', 'Kickboksen', 'Trainer 2'),
  ('Woensdag', 3, '18:00', '19:00', 'Thaiboksen', 'Trainer 3'),
  ('Donderdag', 4, '19:00', '20:00', 'Boksen', 'Trainer 1'),
  ('Vrijdag', 5, '18:00', '19:00', 'Kickboksen', 'Trainer 2'),
  ('Zaterdag', 6, '11:00', '12:00', 'Thaiboksen', 'Trainer 3')
on conflict (day, start_time, style) do nothing;
