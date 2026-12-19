begin;
set local lock_timeout = '5s';
-- Serialize retries on the existing owner row. No client payloads retained.
alter table cubikal.user_preferences add column last_request uuid,
 add column deleting boolean not null default false, add column last_fingerprint text, add column last_result uuid;
create index workspace_activity on cubikal.application_events(owner_id,created_at desc);
create index workspace_apps on cubikal.applications(owner_id,updated_at desc);
create index workspace_reminders on cubikal.reminders(owner_id,due_at);
alter table cubikal.application_documents add constraint own_object_key
 check (object_key = owner_id::text || '/' || application_id::text || '/' || id::text || '.pdf') not valid;

commit;
