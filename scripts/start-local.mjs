import { resolve } from 'node:path'
if (
  process.env.CUBIKAL_TEST_DB !== '1' &&
  (await import('node:fs')).existsSync('.env.local')
)
  process.loadEnvFile('.env.local')
const port = Number(process.env.PORT || 3100)
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw Error('Invalid port')
if (
  ['staging', 'production'].includes(process.env.CUBIKAL_ENV) ||
  process.env.APP_ORIGIN ||
  process.env.BETTER_AUTH_SECRET
)
  throw Error('Use a separate development environment.')
Object.assign(process.env, {
  CUBIKAL_MODE: 'local',
  CUBIKAL_ENV: 'development',
  CUBIKAL_LOCAL_ROOT: resolve('.'),
  HOSTNAME: '127.0.0.1',
  PORT: String(port),
})
await import('../.next/standalone/server.js')
