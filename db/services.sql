grant cubikal_app to cubikal_runtime;
create schema ops;
create table ops.jobs (
 id bigint generated always as identity primary key, kind text not null, target text not null,
 run_at timestamptz not null, attempts smallint not null default 0, lease uuid,
 state text not null default 'queued' check(state in ('queued','running','failed','done')),
 last_error text, updated_at timestamptz not null default now(), unique(kind,target)
);
create index jobs_ready on ops.jobs(run_at) where state in ('queued','running');
create function ops.schedule_reminder() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' or new.status <> 'pending' then
   delete from ops.jobs where kind='reminder' and target=old.id::text;
 elsif tg_op='INSERT' or old.status is distinct from new.status or old.due_at is distinct from new.due_at then
   insert into ops.jobs(kind,target,run_at) values('reminder',new.id::text,new.due_at)
   on conflict(kind,target) do update set run_at=excluded.run_at,state='queued',attempts=0,lease=null,last_error=null,updated_at=now();
 end if;
 return null;
end $$;
create trigger queue_reminders after insert or update or delete on cubikal.reminders
 for each row execute function ops.schedule_reminder();
insert into ops.jobs(kind,target,run_at) select 'reminder',id::text,due_at from cubikal.reminders where status='pending';
create function ops.remove_object() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.object_key=old.owner_id::text||'/'||old.application_id::text||'/'||old.id::text||'.pdf' then
   insert into ops.jobs(kind,target,run_at) values('purge',old.object_key,now()) on conflict do nothing;
 end if;
 return null;
end $$;
create trigger purge_file after delete on cubikal.application_documents for each row execute function ops.remove_object();
create function ops.deliver(reminder uuid) returns void language sql security definer set search_path='' as $$
 insert into cubikal.application_events(owner_id,actor,application_id,kind,detail)
 select owner_id,owner_id,application_id,'reminder','Reminder due · '||description from cubikal.reminders
 where id=reminder and status='pending' and due_at<=now()
$$;
create function ops.maintain() returns void language plpgsql security definer set search_path='' as $$
begin
 delete from public.ba_session where "expiresAt"<now();
 delete from public.ba_verification where "expiresAt"<now();
 delete from public.ba_limit where until_at<now();
 delete from ops.jobs where state='done' and updated_at<now()-interval '7 days';
end $$;
revoke execute on all functions in schema ops from public;
grant usage on schema ops to cubikal_worker;
grant select,update on ops.jobs to cubikal_worker;
grant execute on function ops.deliver(uuid), ops.maintain() to cubikal_worker;
