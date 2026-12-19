import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'

test(
  'Gmail OAuth, review, deduplication, RLS and disconnection with a fake Google endpoint',
  { timeout: 45000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'cubikal-gmail-'))
    const base = 'http://127.0.0.1:3137'
    const child = spawn(
      process.execPath,
      ['--import', './tests/google-double.mjs', '.next/standalone/server.js'],
      {
        env: {
          ...process.env,
          CUBIKAL_ENV: 'development',
          CUBIKAL_MODE: 'local',
          CUBIKAL_LOCAL_ROOT: dir,
          CUBIKAL_TEST_DB: '1',
          HOSTNAME: '127.0.0.1',
          PORT: '3137',
          GMAIL_CLIENT_ID: 'test-id',
          GMAIL_CLIENT_SECRET: 'test-secret',
          GMAIL_TOKEN_KEY: randomBytes(32).toString('hex'),
        },
        stdio: 'inherit',
      },
    )
    t.after(async () => {
      if (child.exitCode === null) {
        const closed = once(child, 'exit')
        child.kill()
        await closed
      }
      await rm(dir, { recursive: true, force: true })
    })
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw Error('start failed')
      if (
        await fetch(base + '/api/health')
          .then((r) => r.ok)
          .catch(() => false)
      )
        break
      await wait(100)
    }
    function client() {
      const cookies = new Map()
      let w
      async function send(path, action, extra = {}, expected = 200) {
        const res = await fetch(base + '/api/' + path, {
          method: action ? 'POST' : 'GET',
          redirect: 'manual',
          headers: {
            cookie: [...cookies.values()].join('; '),
            origin: base,
            'content-type': 'application/json',
          },
          body: action
            ? JSON.stringify({
                action,
                revision: w?.revision,
                workspaceId: w?.user.id,
                ...extra,
              })
            : undefined,
        })
        for (const c of res.headers.getSetCookie())
          cookies.set(c.split('=')[0], c.split(';')[0])
        if (res.status === 303) return res.headers.get('location')
        const data = await res.json()
        assert.equal(res.status, expected, action + ' ' + (data.error || ''))
        if (data.workspace) w = data.workspace
        assert.doesNotMatch(
          JSON.stringify(data),
          /test-refresh|test-secret|test-access|sealed_token/,
        )
        return data
      }
      return {
        send,
        get w() {
          return w
        },
        signup: () =>
          send('workspace', 'signup', {
            email: randomUUID() + '@example.test',
            password: randomUUID(),
          }),
      }
    }
    const a = client(),
      b = client()
    await a.send('gmail', 'scan', {}, 401)
    await a.signup()
    await b.signup()
    const start = await a.send('gmail', 'connect')
    const params = new URL(start.url).searchParams
    assert.equal(
      params.get('scope'),
      'https://www.googleapis.com/auth/gmail.readonly',
    )
    assert.equal(params.get('code_challenge_method'), 'S256')
    assert.equal(params.get('redirect_uri'), base + '/api/gmail/callback')
    const path = 'gmail/callback?code=test&state='
    assert.match(await a.send(path + 'wrong'), /failed/)
    const callback = path + params.get('state')
    assert.match(await b.send(callback), /failed/)
    assert.match(await a.send(callback), /connected/)
    assert.match(await a.send(callback), /failed/)
    await a.send('workspace')
    assert.equal(a.w.gmail.email, 'tester@example.test')
    const { matches } = await a.send('gmail', 'scan')
    assert.equal(matches.length, 2)
    assert.equal(matches[0].description, 'Build maps.')
    assert.equal(matches[0].thread_key, matches[1].thread_key)
    assert.equal(a.w.mail.length, 0)
    await b.send('workspace', 'importMail', matches[0], 403)
    await a.send(
      'workspace',
      'importMail',
      { ...matches[0], subject: 'tampered' },
      403,
    )
    const { id } = await a.send('workspace', 'importMail', matches[0])
    await a.send('workspace', 'importMail', matches[0], 409)
    await a.send('workspace', 'importMail', {
      ...matches[1],
      company: 'Orbit Works',
      title: 'Designer',
      target: id,
      advance: true,
    })
    assert.equal(a.w.applications.length, 1)
    assert.equal(a.w.applications[0].stage, 'INTERVIEW')
    assert.equal(a.w.mail.length, 2)
    await b.send('workspace')
    assert.equal(b.w.mail.length, 0)
    assert.equal(b.w.gmail.email, null)
    await b.send(
      'workspace',
      'importMail',
      {
        ...matches[0],
        source_key: 'paste-' + 'a'.repeat(64),
        thread_key: null,
        target: id,
      },
      404,
    )
    assert.equal((await a.send('gmail', 'disconnect')).revoked, true)
    await a.send('workspace')
    assert.equal(a.w.gmail.email, null)
    assert.equal(a.w.mail.length, 2)
    await a.send('workspace', 'deleteApplication', { id, confirm: true })
    assert.equal(a.w.mail.length, 0)
  },
)
