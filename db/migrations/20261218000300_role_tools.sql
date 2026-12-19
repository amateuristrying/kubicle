begin;
alter table cubikal.companies add column overview text;
create table cubikal.saved_jobs (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users on delete cascade,
 job_id uuid not null, created_at timestamptz not null default now(),
 unique(owner_id,job_id), foreign key(owner_id,job_id) references cubikal.private_jobs(owner_id,id) on delete cascade
);
create table cubikal.application_notes (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users on delete cascade,
 application_id uuid not null, kind text not null check(kind in ('Note','Task','Question','Requirement','Preparation note')),
 content text not null check(length(trim(content)) between 1 and 10000), done boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(owner_id,application_id) references cubikal.applications(owner_id,id) on delete cascade
);
create table cubikal.recruiters (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users on delete cascade,
 application_id uuid not null, contact text not null check(length(trim(contact)) between 1 and 500),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(owner_id,application_id),foreign key(owner_id,application_id) references cubikal.applications(owner_id,id) on delete cascade
);
create table cubikal.application_documents (
 id uuid primary key default gen_random_uuid(),owner_id uuid not null default auth.uid() references auth.users on delete cascade,
 application_id uuid not null,object_key text not null unique, name text not null,created_at timestamptz not null default now(),
 foreign key(owner_id,application_id) references cubikal.applications(owner_id,id) on delete cascade
);
create table cubikal.conversations (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users on delete cascade,
 application_id uuid not null, draft text not null check(length(draft)<=8000), updated_at timestamptz not null default now(),
 created_at timestamptz not null default now(),unique(owner_id,application_id),
 foreign key(owner_id,application_id) references cubikal.applications(owner_id,id) on delete cascade
);
create index notes_by_application on cubikal.application_notes(owner_id,application_id,created_at desc);
create index documents_by_application on cubikal.application_documents(owner_id,application_id);
do $$
declare t text;
begin
 foreach t in array array['saved_jobs','application_notes','recruiters','application_documents','conversations'] loop
  execute format('alter table cubikal.%I enable row level security',t);
  execute format('create policy owned on cubikal.%I for all to cubikal_app using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()))',t);
  execute format('grant select, insert, update, delete on cubikal.%I to cubikal_app',t);
 end loop;
end $$;
commit;
