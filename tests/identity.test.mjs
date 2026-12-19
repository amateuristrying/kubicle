import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { config, createApi } from '../dist/identity.js'
import { serverFor } from '../api/server.mjs'

const id = crypto.randomUUID()
const other = crypto.randomUUID()
const project = config('https://project.example', 'sb_publishable_fixture')
const auth = 'Bearer fixture.header.signature'
const user = {
  id,
  role: 'authenticated',
  is_anonymous: false,
  email: 'private@example.invalid',
}
const profile = {
  user_id: id,
  display_name: 'Mira K.',
  time_zone: 'Asia/Kolkata',
}
const spec = JSON.parse(readFileSync('contracts/openapi.json', 'utf8'))

function setup(...outputs) {
  const calls = []
  const api = createApi(project, async (url, options) => {
    calls.push({ url, options })
    const item = outputs.shift()
    if (item instanceof Error) throw item
    return item instanceof Response ? item : Response.json(item)
  })
  const run = (path = '/v1/me', token = auth, method = 'GET') =>
    api(
      new Request('https://api.example' + path, {
        headers: { authorization: token },
        method,
      }),
    )
  return { calls, run, api }
}

async function expectFailure(response, status, code) {
  assert.equal(response.status, status)
  assert.deepEqual(await response.json(), { error: { code } })
  assert.match(response.headers.get('cache-control'), /no-store/)
  assert.ok(response.headers.get('x-request-id'))
}

test('require TLS outside local development and reject privileged keys', () => {
  for (const url of [
    'http://example.org',
    'https://user@example.org',
    'https://example.org/api',
    'https://example.org?key=value',
    'file:///tmp/test',
  ]) {
    assert.throws(() => config(url, project.key))
  }
  for (const key of ['', 'sb_secret_example', 'ey.fake.role']) {
    assert.throws(() => config(project.origin, key))
  }
  assert.equal(
    config('http://127.0.0.1:54321', project.key).origin,
    'http://127.0.0.1:54321',
  )
})

test('health is public and performs no external calls', async () => {
  const { run, calls } = setup()
  assert.deepEqual(await (await run('/health', '')).json(), { status: 'ok' })
  assert.equal(calls.length, 0)
})

test('route, method and query cannot override the owner', async () => {
  const { run, calls } = setup()
  await expectFailure(await run('/v1/me?user_id=' + other), 400, 'bad_request')
  await expectFailure(await run('/v1/me/' + other), 404, 'not_found')
  await expectFailure(
    await run('/v1/me', auth, 'POST'),
    405,
    'method_not_allowed',
  )
  assert.equal(calls.length, 0)
})

test('missing or malformed credentials never reach Auth', async () => {
  const { run, calls } = setup()
  for (const token of [
    '',
    'Basic example',
    'Bearer a.b',
    auth + ', ' + auth,
    auth + 'z'.repeat(8192),
  ]) {
    await expectFailure(await run('/v1/me', token), 401, 'unauthorized')
  }
  assert.equal(calls.length, 0)
})

test('verify remotely, bind owner filter and forward only caller credentials', async () => {
  const { run, calls } = setup(user, [
    { ...profile, private_notes: 'never return' },
  ])
  const res = await run()
  assert.equal(res.status, 200)
  assert.match(res.headers.get('cache-control'), /no-store/)
  assert.deepEqual(await res.json(), {
    userId: id,
    profile: { displayName: 'Mira K.', timeZone: 'Asia/Kolkata' },
  })
  assert.deepEqual(
    calls.map((x) => x.url.pathname),
    ['/auth/v1/user', '/rest/v1/profiles'],
  )
  assert.equal(calls[1].url.searchParams.get('user_id'), 'eq.' + id)
  assert.equal(
    calls[1].url.searchParams.get('select'),
    'user_id,display_name,time_zone',
  )
  for (const { url, options } of calls) {
    assert.equal(url.origin, project.origin)
    assert.equal(options.headers.authorization, auth)
    assert.equal(options.headers.apikey, project.key)
    assert.equal(options.redirect, 'error')
    assert.ok(options.signal instanceof AbortSignal)
  }
})

test('first visit returns a null profile without creating a record', async () => {
  assert.deepEqual(await (await setup(user, []).run()).json(), {
    userId: id,
    profile: null,
  })
})

test('deny expired, anonymous, non-user and unverified role responses', async () => {
  for (const data of [
    new Response(null, { status: 401 }),
    new Response(null, { status: 403 }),
    { ...user, is_anonymous: true },
    { ...user, role: 'service_role' },
    { id },
  ]) {
    const { calls, run } = setup(data)
    await expectFailure(await run(), 401, 'unauthorized')
    assert.equal(calls.length, 1)
  }
})

test('never turn a malformed Auth identifier into a filter', async () => {
  const { run, calls } = setup({ ...user, id: 'unexpected' })
  await expectFailure(await run(), 503, 'unavailable')
  assert.equal(calls.length, 1)
})

test('reject cross-user, duplicate, partial and malformed profile rows', async () => {
  for (const rows of [
    [{ ...profile, user_id: other }],
    [profile, profile],
    [null],
    {},
    [{ ...profile, time_zone: 'Wrong/Place' }],
    [{ ...profile, display_name: '' }],
  ]) {
    await expectFailure(await setup(user, rows).run(), 503, 'unavailable')
  }
})

test('outages and upstream details stay private', async () => {
  for (const outputs of [
    [new Error(auth)],
    [new Response(auth, { status: 429 })],
    [user, new Response(auth, { status: 500 })],
    [user, new Response(auth)],
    [user, new Error(auth)],
  ]) {
    await expectFailure(await setup(...outputs).run(), 503, 'unavailable')
  }
  await expectFailure(
    await setup(user, new Response(null, { status: 401 })).run(),
    401,
    'unauthorized',
  )
})

test('OpenAPI declares authentication and exact response fields', () => {
  assert.deepEqual(spec.paths['/health'].get.security, [])
  const me = spec.paths['/v1/me'].get
  assert.deepEqual(me.security, [{ bearerAuth: [] }])
  const schema = me.responses[200].content['application/json'].schema
  assert.deepEqual(schema.required, ['userId', 'profile'])
  assert.equal(schema.additionalProperties, false)
  assert.deepEqual(schema.properties.profile.oneOf[1].required, [
    'displayName',
    'timeZone',
  ])
})

test('HTTP adapter redacts logs and rejects duplicate credentials without opening a socket', async () => {
  const { api, calls } = setup(user, [profile])
  const logs = []
  const server = serverFor(api, (line) => logs.push(line))
  const request = server.listeners('request')[0]
  for (const duplicate of [false, true]) {
    const req = {
      method: 'GET',
      url: '/v1/me',
      headers: { authorization: auth },
      headersDistinct: { authorization: duplicate ? [auth, auth] : [auth] },
    }
    const res = {
      on() {},
      getHeader(key) {
        return this.headers[key.toLowerCase()]
      },
      writeHead(status, headers) {
        this.statusCode = status
        this.headers = Object.fromEntries(new Headers(headers))
      },
      end(body) {
        this.body = JSON.parse(body)
      },
    }
    await request(req, res)
    assert.equal(res.statusCode, duplicate ? 400 : 200)
    if (!duplicate) assert.equal(res.body.userId, id)
    assert.ok(JSON.parse(logs.at(-1)).requestId)
  }
  assert.equal(calls.length, 2)
  assert.doesNotMatch(logs.join(''), /fixture|Mira|private@example/)
})
