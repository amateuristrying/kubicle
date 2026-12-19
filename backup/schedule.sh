#!/bin/bash
set -eu
trap 'exit 0' TERM INT
while true; do
 if [ "$(cat /state/success 2>/dev/null || true)" != "$(date -u +%F)" ]; then
   if ! bash /opt/daily.sh; then
     date -u > /state/failed
     echo '{"event":"backup_failed"}' >&2
   fi
 fi
 sleep 1800 &
 wait $!
done
