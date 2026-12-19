begin;

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(btrim(display_name)) > 0 and char_length(display_name) <= 100),
  time_zone text not null default 'UTC' check (char_length(time_zone) between 1 and 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
grant select (user_id, display_name, time_zone) on public.profiles to authenticated;

-- Phase 0 exposes read access only. Do not implicitly enable profile writes.
create policy own_profile on public.profiles for select to authenticated
using (
  user_id = (select auth.uid())
  and ((select auth.jwt()) ->> 'is_anonymous') = 'false'
);

commit;
