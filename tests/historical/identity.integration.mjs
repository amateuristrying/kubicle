import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { config, createApi } from '../../dist/identity.js'
import { serverFor } from '../../api/server.mjs'

// Only run against the disposable local Supabase CLI stack. No hosted overrides.
const origin = 'http://127.0.0.1:54321'
function sql(statement) {
  execFileSync('psql', ['-X', '-q', '-h', '127.0.0.1', '-p', '54322', '-U', 'postgres',
    '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], {
    env: { PATH: process.env.PATH, PGPASSWORD: 'postgres' }, input: statement,
  })
}

test('local Supabase Auth → HTTP → RLS with two fresh users', async t => {
  const project = config(origin, process.env.SUPABASE_PUBLISHABLE_KEY)
  const server = serverFor(createApi(project))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  const ids = []
  t.after(() => {
    for (const id of ids) sql("delete from auth.users where id = '" + id + "';")
  })
  const me = token => fetch(base + '/v1/me', { headers: { authorization: 'Bearer ' + token } })
  const accounts = []
  for (const [name, zone] of [['Mira', 'Asia/Kolkata'], ['Dev', 'Europe/London']]) {
    const response = await fetch(origin + '/auth/v1/signup', {
      method: 'POST', redirect: 'error',
      headers: { apikey: project.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'cubikal-' + crypto.randomUUID() + '@example.com',
        password: crypto.randomUUID() + 'aZ1!' }),
    })
    assert.equal(response.status, 200)
    const { access_token: token, user } = await response.json()
    assert.ok(token && /^[a-f0-9-]{36}$/.test(user.id))
    ids.push(user.id)
    assert.deepEqual(await (await me(token)).json(), { userId: user.id, profile: null })
    sql("insert into public.profiles(user_id, display_name, time_zone) values ('" +
      user.id + "', '" + name + "', '" + zone + "');")
    accounts.push({ id: user.id, name, zone, token })
  }
  for (const { id, name, zone, token } of accounts) {
    const response = await me(token)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { userId: id, profile: { displayName: name, timeZone: zone } })
    const headers = { apikey: project.key, authorization: 'Bearer ' + token }
    const direct = await fetch(origin + '/rest/v1/profiles?select=user_id', { headers })
    assert.equal(direct.status, 200)
    assert.deepEqual(await direct.json(), [{ user_id: id }])
    const write = await fetch(origin + '/rest/v1/profiles?user_id=eq.' + id, {
      method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ display_name: 'forbidden' }),
    })
    assert.equal(write.status, 403)
  }
  assert.equal((await me('invalid.invalid.invalid')).status, 401)
})
