-- Crystal Crypt leaderboard for Supabase (SQL Editor → New query → Run).
-- Players can only READ and ADD rows; nobody can change or delete other scores.
-- Safe to run again on an existing table.

create table if not exists public.scores (
  id           bigint generated always as identity primary key,
  name         text        not null check (char_length(name) between 2 and 16),
  depth        integer     not null check (depth between 1 and 10000),
  character    text        not null check (char_length(character) between 1 and 32),
  kills        integer     not null check (kills between 0 and 1000000),
  duration_sec integer     not null check (duration_sec between 0 and 360000),
  created_at   timestamptz not null default now()
);

create index if not exists scores_rank_idx on public.scores (depth desc, kills desc, duration_sec asc);

-- New Supabase projects don't expose tables created in the SQL Editor to the
-- public API automatically: allow the anon (publishable) key to read and add.
grant select, insert on public.scores to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

-- Row Level Security: without policies the anon key could not do anything.
alter table public.scores enable row level security;

-- Older versions of this script used Czech policy names – remove them.
drop policy if exists "Kdokoli čte žebříček" on public.scores;
drop policy if exists "Kdokoli přidá svůj výsledek" on public.scores;

drop policy if exists "Anyone can read the leaderboard" on public.scores;
create policy "Anyone can read the leaderboard" on public.scores
  for select to anon, authenticated using (true);

drop policy if exists "Anyone can add their score" on public.scores;
create policy "Anyone can add their score" on public.scores
  for insert to anon, authenticated with check (true);

-- No update/delete policies => nobody (with the anon key) can change or delete scores.

-- Daily challenge: mode and day. Existing scores get the mode 'endless'.
alter table public.scores add column if not exists mode text not null default 'endless';
alter table public.scores add column if not exists day date;
alter table public.scores drop constraint if exists scores_mode_check;
alter table public.scores add constraint scores_mode_check
  check (mode in ('endless', 'daily') and (mode = 'endless' or day is not null));
create index if not exists scores_daily_idx on public.scores (mode, day, depth desc, kills desc);
