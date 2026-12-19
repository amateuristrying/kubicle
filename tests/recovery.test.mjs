import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { pgDump } from '@electric-sql/pglite-tools/pg_dump'
import { migrate } from '../scripts/migrate.mjs'
import { runOne, deliverReminder } from '../scripts/queue.mjs'
import { randomUUID } from 'node:crypto'

test('migrate twice, enforce grants, retry jobs and restore a pg_dump into a new database', async (t) => {
  const db = await PGlite.create(),
    restored = await PGlite.create()
  t.after(async () => {
    await db.close()
    await restored.close()
  })
  function client(pg) {
    const c = {
      async query(sql, params) {
        if (!params && sql.includes(';')) return pg.exec(sql)
        const r = await pg.query(sql, params)
        return { ...r, rowCount: r.rows.length }
      },
      release() {},
    }
    return { ...c, connect: async () => c }
  }
  const c = client(db)
  await migrate(c)
  await migrate(c)
  const id = randomUUID()
  await db.exec(`
  set role cubikal_identity;
  insert into ba_user(id,name,email) values('${id}','QA','restore@example.test');
  reset role;
  set role cubikal_runtime;
 `)
  await assert.rejects(db.query('select * from ba_user'), { code: '42501' })
  await assert.rejects(db.query('select * from cubikal.companies'), {
    code: '42501',
  })
  await db.exec(`
  begin;set local role cubikal_app;
  set local request.jwt.claim.sub='${id}';
  insert into cubikal.companies(name) values('Restore');
  insert into cubikal.private_jobs(company_id,title) select id,'Lead' from cubikal.companies;
  insert into cubikal.applications(job_id,stage) select id,'INTERVIEW' from cubikal.private_jobs;
  insert into cubikal.reminders(application_id,description,kind,due_at) select id,'Review','Interview',now() from cubikal.applications;
  commit;
  begin;set local role cubikal_app;`)
  assert.equal(
    (await db.query('select * from cubikal.companies')).rows.length,
    0,
  )
  await db.exec('commit;reset role;set role cubikal_worker')
  await assert.rejects(db.query('select * from cubikal.applications'), {
    code: '42501',
  })
  await runOne(c, {
    reminder: async () => {
      throw Error('transient')
    },
  })
  assert.equal(
    (await db.query('select state from ops.jobs')).rows[0].state,
    'queued',
  )
  await db.exec('update ops.jobs set run_at=now()')
  await runOne(c, { reminder: deliverReminder })
  assert.equal(
    (await db.query('select state from ops.jobs')).rows[0].state,
    'done',
  )
  await db.exec('reset role')
  const dump = await pgDump({ pg: db, args: ['--no-owner'] })
  const sql = (await dump.text()).replace(/^\\(?:un)?restrict .*$/gm, '')
  await restored.exec(
    'create role anon;create role authenticated;create role cubikal_app;create role cubikal_runtime;create role cubikal_worker;create role cubikal_identity;create role cubikal_backup;',
  )
  await restored.exec(sql)
  await restored.exec('reset search_path')
  const restoredData = await restored.query(
    'select a.stage,e.detail,a.owner_id from cubikal.applications a join cubikal.application_events e on a.id=e.application_id',
  )
  assert.deepEqual(restoredData.rows, [
    { stage: 'INTERVIEW', detail: 'Reminder due · Review', owner_id: id },
  ])
  await migrate(client(restored))
  await restored.exec('delete from public.ba_user')
  assert.equal(
    (await restored.query('select * from cubikal.reminders')).rows.length,
    0,
  )
})

test('offline migration retains owners and events without copying passwords or sessions', async (t) => {
  const { importUsers } = await import('../scripts/import-local.mjs')
  const { readFileSync, readdirSync } = await import('node:fs')
  const old = await PGlite.create(),
    target = await PGlite.create()
  t.after(async () => {
    await old.close()
    await target.close()
  })
  await old.exec(readFileSync('server/local.sql', 'utf8'))
  for (const file of readdirSync('db/migrations').sort().slice(0, 3))
    await old.exec(readFileSync('db/migrations/' + file, 'utf8'))
  const owner = randomUUID()
  await old.exec(`
 insert into auth.users(id,email,password_hash) values('${owner}','migration@example.test','do-not-transfer');
 insert into auth.sessions(digest,user_id) values('do-not-transfer','${owner}');
 set request.jwt.claim.sub='${owner}';
 insert into cubikal.user_preferences(revision) values(17);
 insert into cubikal.companies(name) values('Existing');
 insert into cubikal.private_jobs(company_id,title) select id,'Existing job' from cubikal.companies;
 insert into cubikal.applications(job_id,stage) select id,'INTERVIEW' from cubikal.private_jobs;
 insert into cubikal.application_events(application_id,kind,detail) select id,'stage','Interview' from cubikal.applications;
 insert into cubikal.reminders(application_id,description,kind,due_at) select id,'Review','Interview',now() from cubikal.applications;
 `)
  const client = {
    query: (sql, args) =>
      !args && sql.includes(';') ? target.exec(sql) : target.query(sql, args),
  }
  await migrate(client)
  await importUsers(old, client)
  await assert.rejects(importUsers(old, client), /empty target/)
  assert.deepEqual(
    (await target.query('select id,"emailVerified" from ba_user')).rows,
    [{ id: owner, emailVerified: false }],
  )
  assert.equal((await target.query('select * from ba_account')).rows.length, 0)
  assert.equal((await target.query('select * from ba_session')).rows.length, 0)
  assert.equal((await target.query('select * from ops.jobs')).rows.length, 1)
  assert.equal(
    Number(
      (await target.query('select revision from cubikal.user_preferences'))
        .rows[0].revision,
    ),
    17,
  )
  assert.deepEqual(
    (await target.query('select * from cubikal.application_events')).rows,
    (await old.query('select * from cubikal.application_events')).rows,
  )
})
