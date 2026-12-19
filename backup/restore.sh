#!/bin/bash
# Run on a recovery host with PostgreSQL 17 client tools and an empty, isolated cluster.
set -euo pipefail
umask 077
: "${BACKUP_BUCKET:?}" "${DOCUMENT_BUCKET:?}" "${PGHOST:?}" "${PGUSER:?}" "${AWS_PROFILE:?}" "${PGDATABASE:?}"
[[ "$PGDATABASE" == cubikal && "$PGUSER" == postgres && "$AWS_PROFILE" != default ]]
[[ "${1:-}" =~ ^daily/[0-9]{8}T[0-9]{6}Z-[0-9a-f-]{36}\.dump$ ]]
export AWS_DEFAULT_REGION=ap-south-1
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
key=$1
sha=$(aws s3api head-object --bucket "$BACKUP_BUCKET" --key "$key" --query Metadata.sha256 --output text)
[[ "$sha" =~ ^[a-f0-9]{64}$ ]]
aws s3 cp "s3://$BACKUP_BUCKET/$key" "$work/recovery.dump" --only-show-errors
echo "$sha  $work/recovery.dump" | sha256sum -c -
aws s3api list-objects-v2 --bucket "$DOCUMENT_BUCKET" --prefix erased/ --output json > "$work/erasures"
python3 - "$work/erasures" > "$work/apply.sql" <<'PY'
import json,re,sys
print("begin; delete from public.ba_session; delete from public.ba_verification;")
for row in json.load(open(sys.argv[1])).get('Contents',[]):
    name=row['Key']
    if not re.fullmatch(r'erased/[a-f0-9]{64}',name): raise ValueError('Unknown marker')
    print("delete from public.ba_user where encode(sha256(convert_to(id::text,'UTF8')),'hex')='%s';" % name[7:])
print("commit;")
PY
psql -X -Atc "select to_regclass('public.ba_user') is null and not exists(select 1 from pg_roles where rolname like 'cubikal_%')" | grep -qx t
psql -X -v ON_ERROR_STOP=1 <<'SQL'
create role anon nologin;
create role authenticated nologin;
create role cubikal_app nologin noinherit nobypassrls;
create role cubikal_runtime login noinherit nobypassrls connection limit 8;
create role cubikal_identity login noinherit nobypassrls connection limit 6;
create role cubikal_worker login noinherit nobypassrls connection limit 3;
create role cubikal_backup login inherit bypassrls connection limit 2;
grant pg_read_all_data to cubikal_backup;
grant cubikal_app to cubikal_runtime;
SQL
pg_restore --exit-on-error --single-transaction -d "$PGDATABASE" "$work/recovery.dump"
psql -X -v ON_ERROR_STOP=1 -f "$work/apply.sql"
echo "Restore complete. Keep the cluster isolated until migrations, ownership, history and file checks pass."
