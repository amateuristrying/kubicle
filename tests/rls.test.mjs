import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

test('PostgreSQL enforces ownership, composite references, append-only events and erasure', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  await db.exec(readFileSync('server/local.sql', 'utf8'))
  for (const f of readdirSync('db/migrations').sort())
    await db.exec(readFileSync('db/migrations/' + f, 'utf8'))
  const run = async (sql, args) => (await db.query(sql, args)).rows
  const a = randomUUID(),
    b = randomUUID()
  await run(
    "insert into auth.users(id,email,password_hash) values($1,'a@example.test','unused'),($2,'b@example.test','unused')",
    [a, b],
  )
  const tables = await run(
    "select relname,relrowsecurity from pg_class where relnamespace='cubikal'::regnamespace and relkind='r'",
  )
  assert.equal(tables.length, 13)
  for (const row of tables) assert.ok(row.relrowsecurity, row.relname)
  await db.exec('set role cubikal_app')
  await run("select set_config('request.jwt.claim.sub',$1,false)", [a])
  const [{ id: company }] = await run(
    "insert into cubikal.companies(name) values('Cloudline') returning id",
  )
  const [{ id: job }] = await run(
    "insert into cubikal.private_jobs(company_id,title) values($1,'Planner') returning id",
    [company],
  )
  const [{ id: app }] = await run(
    "insert into cubikal.applications(job_id,stage) values($1,'APPLIED') returning id",
    [job],
  )
  await run(
    "insert into cubikal.application_events(application_id,kind,detail) values($1,'created','Applied')",
    [app],
  )
  await run(
    "insert into public.profiles(user_id,display_name) values($1,'Private')",
    [a],
  )
  await run('insert into cubikal.user_preferences default values')
  await run('insert into cubikal.saved_jobs(job_id) values($1)', [job])
  await run(
    "insert into cubikal.application_notes(application_id,kind,content) values($1,'Note','confidential')",
    [app],
  )
  await run(
    "insert into cubikal.conversations(application_id,draft) values($1,'confidential')",
    [app],
  )
  await run(
    "insert into cubikal.recruiters(application_id,contact) values($1,'confidential')",
    [app],
  )
  await run(
    "insert into cubikal.reminders(application_id,description,due_at,kind) values($1,'Call',now(),'Interview')",
    [app],
  )
  await run(
    "insert into cubikal.mail_connections(email,sealed_token) values('a@example.test','sealed')",
  )
  await run(
    "insert into cubikal.application_mail(application_id,source_key,subject,sender,excerpt,signal,received_at) values($1,'abc','subject','sender','private','Applied',now())",
    [app],
  )
  const doc = randomUUID()
  await run(
    "insert into cubikal.application_documents(id,application_id,name,object_key) values($1,$2,'CV',$3)",
    [doc, app, a + '/' + app + '/' + doc + '.pdf'],
  )
  const owned = [
    ...tables.map((r) => 'cubikal.' + r.relname),
    'public.profiles',
  ]
  for (const table of owned)
    assert.equal((await run('select * from ' + table)).length, 1, table)
  await assert.rejects(run('delete from cubikal.application_events'), {
    code: '42501',
  })
  await assert.rejects(
    run("update cubikal.application_events set detail='bad'"),
    { code: '42501' },
  )
  await assert.rejects(run('select * from auth.users'), { code: '42501' })
  await run("select set_config('request.jwt.claim.sub',$1,false)", [b])
  for (const table of owned) {
    const key = table === 'public.profiles' ? 'user_id' : 'owner_id'
    assert.deepEqual(await run('select * from ' + table), [], table)
    if (table === 'cubikal.application_events') continue
    assert.deepEqual(
      await run(
        'update ' +
          table +
          ' set ' +
          key +
          '=$1 where ' +
          key +
          '=$2 returning *',
        [b, a],
      ),
      [],
      table,
    )
    if (table !== 'public.profiles')
      assert.deepEqual(
        await run('delete from ' + table + ' where owner_id=$1 returning *', [
          a,
        ]),
        [],
        table,
      )
  }
  assert.deepEqual(
    await run(
      "update cubikal.companies set name='Hacked' where id=$1 returning *",
      [company],
    ),
    [],
  )
  assert.deepEqual(
    await run(
      "update cubikal.applications set stage='INTERVIEW' where id=$1 returning id",
      [app],
    ),
    [],
  )
  await assert.rejects(
    run("insert into cubikal.companies(owner_id,name) values($1,'Wrong')", [a]),
    { code: '42501' },
  )
  await assert.rejects(
    run(
      "insert into cubikal.application_notes(application_id,kind,content) values($1,'Note','Wrong parent')",
      [app],
    ),
    { code: '23503' },
  )
  await db.exec('reset role')
  await run('delete from auth.users where id=$1', [a])
  for (const table of owned)
    assert.deepEqual(await run('select * from ' + table), [], table)
})
