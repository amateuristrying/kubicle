#!/bin/bash
set -euo pipefail
umask 077
file=$(realpath "$1")
root=$(mktemp -d)
export PGHOST="$root" PGUSER=postgres PGDATABASE=postgres PGPORT=55323
unset PGPASSWORD
trap 'pg_ctl -D "$root/db" -m fast stop >/dev/null 2>&1 || true; rm -rf "$root"' EXIT
initdb --auth-local=trust --auth-host=reject -U postgres -D "$root/db" >/dev/null
pg_ctl -D "$root/db" -o "-k $root -p 55323 -c listen_addresses='' -c shared_buffers=24MB -c maintenance_work_mem=16MB -c max_connections=10" -l "$root/drill.log" -w start
psql -X -v ON_ERROR_STOP=1 -c "create role anon;create role authenticated;create role cubikal_app;create role cubikal_identity;create role cubikal_runtime;create role cubikal_worker;create role cubikal_backup;"
pg_restore --exit-on-error --single-transaction -d postgres "$file"
psql -X -v ON_ERROR_STOP=1 -Atc "select (count(*)>=6 and (select count(*) from auth.users)=(select count(*) from public.ba_user) and not exists(select 1 from cubikal.applications a left join cubikal.private_jobs j on (j.id,j.owner_id)=(a.job_id,a.owner_id) where j.id is null) and (select bool_and(relrowsecurity) from pg_class where relnamespace='cubikal'::regnamespace and relkind='r')) from public.cubikal_migrations" | grep -qx t
echo '{"event":"restore_drill_passed"}'
