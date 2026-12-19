#!/bin/bash
set -euo pipefail
# Ephemeral CI database. Only the test runner's loopback address is bound.
name="cubikal-ci-$(openssl rand -hex 8)"
export CUBIKAL_CI_PASSWORD=$(openssl rand -hex 32)
docker run -d --rm --name "$name" -e POSTGRES_DB=cubikal -e POSTGRES_PASSWORD="$CUBIKAL_CI_PASSWORD" -p 127.0.0.1::5432 postgres:17-bookworm >/dev/null
trap 'docker stop "$name" >/dev/null' EXIT
export CUBIKAL_CI_PORT=$(docker port "$name" 5432/tcp | cut -d: -f2)
for n in {1..45};do
 if docker exec "$name" pg_isready -h 127.0.0.1 -U postgres -d cubikal;then break;fi
 sleep 1
done
npm run test:integration
docker cp backup/restore-test.sh "$name":/tmp/restore-test.sh
docker exec -u postgres "$name" bash -ec 'pg_dump -U postgres -d cubikal -Fc -f /tmp/cubikal.dump && bash /tmp/restore-test.sh /tmp/cubikal.dump'
