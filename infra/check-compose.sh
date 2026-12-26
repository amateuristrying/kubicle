#!/bin/bash
set -euo pipefail
# Validate a synthetic environment only. No containers or resources are created.
if [[ -n "${COMPOSE_BIN:-}" ]];then cli=("$COMPOSE_BIN");else cli=(docker compose);fi
export CUBIKAL_ENV=staging APP_HOST=staging.example.test APP_ORIGIN=https://staging.example.test
export AWS_REGION=ap-south-1 SES_FROM=qa@example.test PRIVACY_EMAIL=privacy@example.test DOCUMENT_BUCKET=disposable-files BACKUP_BUCKET=disposable-backups
for v in APP_ACCESS_KEY APP_SECRET_KEY BACKUP_ACCESS_KEY BACKUP_SECRET_KEY BETTER_AUTH_SECRET POSTGRES_PASSWORD RUNTIME_PASSWORD IDENTITY_PASSWORD WORKER_PASSWORD BACKUP_PASSWORD;do
 export "$v=$(openssl rand -hex 32)"
done
"${cli[@]}" --env-file /dev/null config --format json | node --input-type=module -e '
 import assert from "node:assert/strict"
 let text=""
 for await(const chunk of process.stdin)text+=chunk
 const {services:s,networks:n}=JSON.parse(text)
 assert(n.database.internal)
 assert.deepEqual(Object.keys(s.db.networks),["database"])
 assert.equal(s.proxy.ports.length,1)
 assert.equal(s.proxy.ports[0].target,443)
 for(const [name,x] of Object.entries(s)){
   if(name!=="proxy")assert(!x.ports)
   if(name!=="migrate")assert(x.healthcheck)
   assert(x.mem_limit)
 }
 assert.equal(s.web.environment.CUBIKAL_MODE,"postgres")
 assert(!s.web.environment.POSTGRES_PASSWORD)
 assert(!s.web.environment.PGPASSWORD)
 assert(!s.worker.environment.BETTER_AUTH_SECRET)
 assert.notEqual(s.backup.environment.AWS_SECRET_ACCESS_KEY,s.web.environment.AWS_SECRET_ACCESS_KEY)
 console.info("Compose isolation and service checks passed")
'
