begin;
set local lock_timeout = '5s';
create table cubikal.mail_connections (
 owner_id uuid primary key default auth.uid() references auth.users on delete cascade,
 email text not null, sealed_token text not null, last_scan timestamptz
);
create table cubikal.application_mail (
 owner_id uuid not null default auth.uid() references auth.users on delete cascade,
 application_id uuid not null, source_key text not null, thread_key text,
 subject text not null, sender text not null, excerpt text not null,
 signal text not null, received_at timestamptz not null,
 primary key(owner_id,source_key),
 foreign key(owner_id,application_id) references cubikal.applications(owner_id,id) on delete cascade
);
create index mail_timeline on cubikal.application_mail(owner_id,application_id,received_at);
do $$
declare t text;
begin
 foreach t in array array['mail_connections','application_mail'] loop
  execute format('alter table cubikal.%I enable row level security',t);
  execute format('create policy owned on cubikal.%I for all to cubikal_app using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()))',t);
  execute format('grant select, insert, update, delete on cubikal.%I to cubikal_app',t);
 end loop;
end $$;
commit;
