begin;
create role cubikal_app nologin noinherit nobypassrls;
grant cubikal_app to current_user;
create schema cubikal;
revoke all on schema cubikal from public, anon, authenticated;
grant usage on schema cubikal, auth, public to cubikal_app;
grant execute on function auth.uid() to cubikal_app;

alter table public.profiles add column location text,
 add column experience text, add column interests text,
 add column skills text, add column salary text;
grant select, insert, update on public.profiles to cubikal_app;
create policy profile_backend on public.profiles for all to cubikal_app
 using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create table cubikal.user_preferences (
 owner_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
 revision bigint not null default 0, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table cubikal.companies (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users on delete cascade,
 name text not null check(length(trim(name)) between 1 and 140), website text, industry text, location text, notes text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(owner_id,id)
);
create unique index private_company_name on cubikal.companies(owner_id,lower(name));
create table cubikal.private_jobs (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users on delete cascade,
 company_id uuid not null, title text not null check(length(trim(title)) between 1 and 160),
 description text, url text check (url is null or url ~ '^https?://'), location text, employment text,
 salary text, currency text, period text, source text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(owner_id,id), foreign key(owner_id,company_id) references cubikal.companies(owner_id,id)
);
create index jobs_by_company on cubikal.private_jobs(owner_id,company_id);
create table cubikal.applications (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users on delete cascade,
 job_id uuid not null, stage text not null check (stage in ('SAVED','APPLIED','ACKNOWLEDGED','SCREENING','INTERVIEW','ASSESSMENT','OFFER','ACCEPTED','REJECTED','WITHDRAWN')),
 applied_on date, archived_at timestamptz, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), unique(owner_id,id), unique(owner_id,job_id),
 foreign key(owner_id,job_id) references cubikal.private_jobs(owner_id,id)
);
create index application_stage on cubikal.applications(owner_id,stage,updated_at desc) where archived_at is null;
create table cubikal.application_events (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users on delete cascade,
 application_id uuid not null, actor uuid not null default auth.uid() check(actor=owner_id),
 kind text not null, detail text not null, previous_stage text, next_stage text,
 created_at timestamptz not null default clock_timestamp(),
 foreign key(owner_id,application_id) references cubikal.applications(owner_id,id) on delete cascade
);
create index event_history on cubikal.application_events(owner_id,application_id,created_at desc);
create table cubikal.reminders (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users on delete cascade,
 application_id uuid not null, description text not null check(length(trim(description)) between 1 and 300),
 due_at timestamptz not null, kind text not null check (kind in ('Interview','Follow-up','Assessment','Other')),
 status text not null default 'pending' check (status in ('pending','completed','dismissed','paused','cancelled')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(owner_id,application_id) references cubikal.applications(owner_id,id) on delete cascade
);
create index upcoming on cubikal.reminders(owner_id,status,due_at);
create index reminder_application on cubikal.reminders(owner_id,application_id);
do $$
declare t text;
begin
 foreach t in array array['user_preferences','companies','private_jobs','applications','application_events','reminders'] loop
  execute format('alter table cubikal.%I enable row level security',t);
  execute format('create policy owned on cubikal.%I for all to cubikal_app using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()))',t);
  execute format('grant select, insert, update, delete on cubikal.%I to cubikal_app',t);
 end loop;
end $$;
revoke update, delete on cubikal.application_events from cubikal_app;
commit;
