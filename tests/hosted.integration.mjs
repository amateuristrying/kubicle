import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes, createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { setTimeout as wait } from 'node:timers/promises'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import pg from 'pg'
import { migrate } from '../scripts/migrate.mjs'
import { runOne, deliverReminder } from '../scripts/queue.mjs'
const host = '127.0.0.1',
  base = 'http://127.0.0.1:3138',
  cloud = 'http://127.0.0.1:3139'
test(
  'Better Auth, database, jobs and AWS SDK requests against local service doubles',
  { timeout: 100000 },
  async (t) => {
    let failDelete = false
    const messages = [],
      objects = new Map(),
      errors = []
    const mock = createServer(async (req, res) => {
      const chunks = []
      for await (const c of req) chunks.push(c)
      const body = Buffer.concat(chunks),
        url = new URL(req.url, cloud),
        key = url.pathname.slice('/cubikal-test/'.length)
      if (
        !req.headers.authorization &&
        !url.searchParams.has('X-Amz-Signature')
      )
        errors.push('unsigned request')
      if (req.url.includes('/email/outbound-emails')) {
        messages.push(JSON.parse(body.toString()))
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ MessageId: randomUUID() }))
        return
      }
      if (req.method === 'PUT') {
        if (req.headers['x-amz-server-side-encryption'] !== 'AES256')
          errors.push('unencrypted')
        objects.set(key, body)
        res.end()
        return
      }
      if (url.searchParams.has('list-type')) {
        const keys = [...objects.keys()].filter((k) =>
          k.startsWith(url.searchParams.get('prefix')),
        )
        res.end(
          '<ListBucketResult>' +
            keys
              .map((k) => '<Contents><Key>' + k + '</Key></Contents>')
              .join('') +
            '</ListBucketResult>',
        )
        return
      }
      if (url.searchParams.has('delete')) {
        if (failDelete) {
          res.statusCode = 403
          res.end('<Error><Code>AccessDenied</Code></Error>')
          return
        }
        let result = ''
        for (const [, k] of body.toString().matchAll(/<Key>([^<]+)<\/Key>/g)) {
          objects.delete(k)
          result += '<Deleted><Key>' + k + '</Key></Deleted>'
        }
        res.end('<DeleteResult>' + result + '</DeleteResult>')
        return
      }
      if (!objects.has(key)) res.statusCode = 404
      res.end(objects.get(key))
    })
    mock.listen(3139, host)
    t.after(() => mock.close())
    const native = Boolean(
      process.env.CUBIKAL_CI_PORT && process.env.CUBIKAL_CI_PASSWORD,
    )
    const port = native ? Number(process.env.CUBIKAL_CI_PORT) : 56432
    const db = native ? null : await PGlite.create()
    const server = db
      ? new PGLiteSocketServer({ db, host, port, maxConnections: 15 })
      : null
    await server?.start()
    const identityPassword = randomUUID(),
      runtimePassword = randomUUID()
    const pool = new pg.Pool({
      host,
      port,
      user: 'postgres',
      password: process.env.CUBIKAL_CI_PASSWORD,
      database: native ? 'cubikal' : 'postgres',
      max: 2,
    })
    let child
    async function stop() {
      if (child?.exitCode === null && child.signalCode === null) {
        const end = once(child, 'exit')
        child.kill('SIGTERM')
        await end
      }
    }
    t.after(async () => {
      await stop()
      await pool.end()
      await server?.stop()
      await db?.close()
    })
    const c = await pool.connect()
    try {
      if (native)
        assert.equal(
          (
            await c.query(
              "select to_regclass('public.cubikal_migrations') as existing",
            )
          ).rows[0].existing,
          null,
        )
      await migrate(c)
      await migrate(c)
      if (native) {
        await c.query(
          "alter role cubikal_identity password '" + identityPassword + "'",
        )
        await c.query(
          "alter role cubikal_runtime password '" + runtimePassword + "'",
        )
      }
    } finally {
      c.release()
    }
    const env = {
      PATH: process.env.PATH,
      HOME: '/tmp',
      NODE_ENV: 'production',
      HOSTNAME: host,
      PORT: '3138',
      CUBIKAL_ENV: 'development',
      CUBIKAL_TEST_DB: '1',
      CUBIKAL_MODE: 'postgres',
      APP_ORIGIN: base,
      PGHOST: host,
      PGPORT: String(port),
      IDENTITY_PASSWORD: identityPassword,
      RUNTIME_PASSWORD: runtimePassword,
      BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
      AWS_REGION: 'ap-south-1',
      AWS_ACCESS_KEY_ID: 'local-test',
      AWS_SECRET_ACCESS_KEY: randomUUID(),
      AWS_ENDPOINT_URL: cloud,
      DOCUMENT_BUCKET: 'cubikal-test',
      SES_FROM: 'qa@example.test',
    }
    async function boot() {
      child = spawn(process.execPath, ['.next/standalone/server.js'], {
        env,
        stdio: 'inherit',
      })
      for (let i = 0; i < 80; i++) {
        const r = await fetch(base + '/api/health').catch(() => null)
        if (r) {
          assert.equal(r.status, 200)
          return
        }
        await wait(150)
      }
      assert.fail('Boot failed')
    }
    await boot()
    function device() {
      const jar = new Map()
      let w
      return {
        get w() {
          return w
        },
        get cookie() {
          return [...jar].map(([k, v]) => k + '=' + v).join('; ')
        },
        async call(action, body = {}, expected = 200) {
          const r = await fetch(base + '/api/workspace', {
            method: action ? 'POST' : 'GET',
            headers: {
              cookie: this.cookie,
              origin: base,
              'content-type': 'application/json',
            },
            body: action
              ? JSON.stringify({
                  action,
                  workspaceId: w?.user.id,
                  revision: w?.revision,
                  ...body,
                })
              : undefined,
          })
          for (const h of r.headers.getSetCookie()) {
            const [k, v] = h.split(';')[0].split('=')
            if (v) {
              assert.match(h, /HttpOnly/i)
              assert.match(h, /SameSite=lax/i)
              jar.set(k, v)
            } else jar.delete(k)
          }
          const data = await r.json()
          assert.equal(
            r.status,
            expected,
            String(action) + ' ' + (data.error || r.status),
          )
          if (r.ok) w = data.workspace
          return data
        },
      }
    }
    const a = device(),
      b = device(),
      other = device()
    const creds = { email: 'alice@example.test', password: randomUUID() },
      credsB = { email: 'bob@example.test', password: randomUUID() }
    const code = () =>
      messages.at(-1).Content.Simple.Body.Text.Data.match(/\d{8}/)[0]
    for (const [d, account] of [
      [a, creds],
      [b, credsB],
    ]) {
      assert.equal((await d.call('signup', account)).verify, true)
      assert.equal(d.w, null)
      assert.equal(messages.at(-1).Destination.ToAddresses[0], account.email)
      await d.call('verify', { email: account.email, code: code() })
      assert.equal(d.w?.user.email, account.email)
      await d.call('profile', { time_zone: 'Asia/Kolkata' })
    }
    const fields = {
      company: 'Atlas',
      title: 'Engineer',
      stage: 'APPLIED',
      notes: 'Private note',
      requestId: randomUUID(),
      revision: a.w.revision,
    }
    const { id } = await a.call('create', fields)
    assert.equal((await a.call('create', fields)).id, id)
    assert.equal(a.w.applications.length, 1)
    await a.call('stage', { id, stage: 'INTERVIEW' })
    await a.call('reminder', {
      id,
      kind: 'Interview',
      description: 'Portfolio',
      due_at: new Date(Date.now() + 60000).toISOString(),
    })
    await pool.query(
      "update ops.jobs set run_at=now()-interval '1 second',state='running' where kind='reminder'",
    )
    await pool.query(
      "update cubikal.reminders set due_at=now()-interval '1 minute'",
    )
    await stop()
    await boot()
    await a.call()
    assert.equal(a.w.reminders.length, 1)
    await pool.query(
      "update ops.jobs set state='running' where kind='reminder'",
    )
    assert.equal(await runOne(pool, { reminder: deliverReminder }), true)
    assert.equal(await runOne(pool, { reminder: deliverReminder }), false)
    await other.call('login', creds)
    assert.equal(
      other.w.events.filter((e) => e.detail.startsWith('Reminder due')).length,
      1,
    )
    assert.equal(other.w.applications[0].stage, 'INTERVIEW')
    await b.call('archive', { id }, 404)
    await b.call(
      'export',
      { workspaceId: a.w.user.id, password: credsB.password },
      401,
    )
    const doc = randomUUID(),
      pdf = '%PDF-1.7\nCV\n%%EOF'
    const file = (d, post = false) =>
      fetch(
        base +
          '/api/documents?workspace=' +
          d.w.user.id +
          '&application=' +
          id +
          '&id=' +
          doc,
        {
          method: post ? 'POST' : 'GET',
          headers: {
            cookie: d.cookie,
            origin: base,
            'content-type': 'application/pdf',
            'x-filename': 'CV.pdf',
          },
          body: post ? pdf : undefined,
          redirect: 'manual',
        },
      )
    assert.equal((await file(b, true)).status, 404)
    assert.equal((await file(a, true)).status, 200)
    assert.equal((await file(b)).status, 404)
    const link = (await file(a)).headers.get('location')
    assert.equal(new URL(link).searchParams.get('X-Amz-Expires'), '60')
    assert.equal(await (await fetch(link)).text(), pdf)
    const exported = await a.call('export', { password: creds.password })
    assert.equal(
      (await (await fetch(exported.download)).json()).documents.length,
      1,
    )
    const isolated = await b.call('export', { password: credsB.password })
    assert.equal(
      (await (await fetch(isolated.download)).json()).applications.length,
      0,
    )
    const stale = other.cookie
    await other.call('logout')
    const replay = async (cookie) =>
      (
        await (
          await fetch(base + '/api/workspace', { headers: { cookie } })
        ).json()
      ).workspace
    assert.equal(await replay(stale), null)
    await other.call('sendCode', { email: creds.email })
    const reset = { email: creds.email, password: randomUUID(), code: code() }
    await other.call('reset', reset)
    await other.call('reset', reset, 400)
    assert.equal(await replay(a.cookie), null)
    await other.call('login', creds, 401)
    await other.call('login', { email: creds.email, password: reset.password })
    const uid = other.w.user.id
    failDelete = true
    await other.call(
      'deleteAccount',
      { confirm: 'DELETE', password: reset.password },
      503,
    )
    assert.equal(
      (await pool.query('select id from ba_user where id=$1', [uid])).rowCount,
      1,
    )
    failDelete = false
    await other.call('deleteAccount', {
      confirm: 'DELETE',
      password: reset.password,
    })
    assert.equal(
      (await pool.query('select id from ba_user where id=$1', [uid])).rowCount,
      0,
    )
    assert.equal(
      (
        await pool.query(
          'select * from cubikal.application_documents where owner_id=$1',
          [uid],
        )
      ).rowCount,
      0,
    )
    assert.ok(
      objects.has('erased/' + createHash('sha256').update(uid).digest('hex')),
    )
    assert.equal(
      [...objects.keys()].filter((k) => !k.startsWith('erased/')).length,
      1,
    )
    assert.equal((await fetch(isolated.download)).status, 200)
    await b.call('deleteAccount', {
      confirm: 'DELETE',
      password: credsB.password,
    })
    assert.equal(
      [...objects.keys()].filter((k) => !k.startsWith('erased/')).length,
      0,
    )
    assert.equal(objects.size, 2)
    const expired = device()
    await pool.query(
      "insert into ba_user(email,name) values('import@example.test','Migrated')",
    )
    await expired.call('sendCode', { email: 'import@example.test' })
    const imported = { email: 'import@example.test', password: randomUUID() }
    await expired.call('reset', { ...imported, code: code() })
    await expired.call('login', imported)
    await pool.query(
      'update ba_session set "expiresAt"=now()-interval \'5 seconds\'',
    )
    await expired.call('profile', { time_zone: 'Asia/Kolkata' }, 401)
    for (let i = 0; i < 10; i++)
      await expired.call(
        'login',
        { email: 'nobody@example.test', password: randomUUID() },
        401,
      )
    await expired.call(
      'login',
      { email: 'nobody@example.test', password: randomUUID() },
      429,
    )
    assert.deepEqual(errors, [])
  },
)
