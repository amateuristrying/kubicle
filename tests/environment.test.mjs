import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hosted, isDevelopment } from '../server/environment.ts'
test('local mode cannot silently replace a hosted database', () => {
  const local = { CUBIKAL_ENV: 'development', CUBIKAL_MODE: 'local' }
  assert.equal(isDevelopment(local), true)
  for (const e of [
    {},
    { ...local, CUBIKAL_ENV: 'production' },
    { ...local, PGHOST: 'db' },
    { ...local, APP_ORIGIN: 'https://app.example.test' },
  ]) {
    assert.equal(isDevelopment(e), false)
    assert.throws(() => hosted(e))
  }
  const env = {
    CUBIKAL_ENV: 'staging',
    CUBIKAL_MODE: 'postgres',
    APP_ORIGIN: 'https://staging.example.test',
    PGHOST: 'db',
    RUNTIME_PASSWORD: crypto.randomUUID(),
    IDENTITY_PASSWORD: crypto.randomUUID(),
    BETTER_AUTH_SECRET: crypto.randomUUID(),
    SES_FROM: 'qa@example.test',
    DOCUMENT_BUCKET: 'test',
    AWS_REGION: 'ap-south-1',
    AWS_ACCESS_KEY_ID: 'test',
    AWS_SECRET_ACCESS_KEY: crypto.randomUUID(),
  }
  assert.equal(hosted(env).test, false)
  for (const override of [
    { CUBIKAL_TEST_DB: '1' },
    { AWS_ENDPOINT_URL: 'http://localhost' },
    { APP_ORIGIN: 'http://staging.example.test' },
    { IDENTITY_PASSWORD: env.RUNTIME_PASSWORD },
    { BETTER_AUTH_SECRET: '' },
  ])
    assert.throws(() => hosted({ ...env, ...override }))
})
