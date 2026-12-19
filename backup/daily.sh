#!/bin/bash
set -euo pipefail
umask 077
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
key="daily/$(date -u +%Y%m%dT%H%M%SZ)-$(cat /proc/sys/kernel/random/uuid).dump"
pg_dump -Fc --lock-wait-timeout=20s -f "$work/source.dump"
pg_restore -l "$work/source.dump" > "$work/list"
grep -q 'TABLE DATA cubikal applications ' "$work/list"
sha=$(sha256sum "$work/source.dump" | cut -d' ' -f1)
aws s3 cp "$work/source.dump" "s3://$BACKUP_BUCKET/$key" --sse AES256 --metadata "sha256=$sha" --only-show-errors
aws s3 cp "s3://$BACKUP_BUCKET/$key" "$work/check.dump" --only-show-errors
echo "$sha  $work/check.dump" | sha256sum -c - >/dev/null
pg_restore --file=/dev/null "$work/check.dump"
if [[ ! -e /state/drill || $(find /state/drill -mmin +10079 -print) ]]; then
 bash /opt/restore-test.sh "$work/check.dump"
 touch /state/drill
fi
date -u +%F > /state/success.tmp
mv /state/success.tmp /state/success
rm -f /state/failed
printf '{"event":"backup_verified","key":"%s","sha256":"%s"}\n' "$key" "$sha"
