import { readFile, readdir, mkdir } from 'node:fs/promises'
import path from 'node:path'
import type { PGlite } from '@electric-sql/pglite'
import type { Pool } from 'pg'

import { hosted, isDevelopment } from './environment'
import { incident } from './monitor'
export const local = isDevelopment(process.env)
const cache = globalThis as typeof globalThis & {
  cubikalLocal?: Promise<PGlite>
  cubikalPool?: Pool
}
export type Query = <T = Record<string, unknown>>(
  sql: string,
  args?: unknown[],
) => Promise<T[]>
export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}

async function openLocal() {
  if (!local) throw new Error('Local storage disabled')
  const { PGlite } = await import('@electric-sql/pglite')
  const dir = path.resolve(
    process.env.CUBIKAL_LOCAL_ROOT || process.cwd(),
    process.env.CUBIKAL_TEST_DB === '1' ? '.cubikal-test' : '.cubikal',
  )
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const db = new PGlite(dir)
  await db.waitReady
  if (
    !(
      await db.query(
        "select 1 from pg_tables where schemaname='public' and tablename='local_migrations'",
      )
    ).rows.length
  ) {
    await db.exec(
      'begin;' +
        (await readFile(path.join(process.cwd(), 'server/local.sql'), 'utf8')) +
        'commit;',
    )
  }
  const base = path.join(process.cwd(), 'db/migrations')
  for (const name of (await readdir(base))
    .filter((n) => /^\d+_\w+\.sql$/.test(n))
    .sort()) {
    if (
      (
        await db.query('select 1 from public.local_migrations where name=$1', [
          name,
        ])
      ).rows.length
    )
      continue
    const sql = await readFile(path.join(base, name), 'utf8')
    if (!/^begin;/i.test(sql) || !/commit;\s*$/i.test(sql))
      throw Error('Expected transactional migration')
    await db.exec(
      sql.replace(
        /commit;\s*$/i,
        "insert into public.local_migrations values ('" + name + "'); commit;",
      ),
    )
  }
  return db
}
export function embedded() {
  return (cache.cubikalLocal ??= openLocal())
}
export async function transaction<T>(
  owner: string,
  work: (q: Query) => Promise<T>,
): Promise<T> {
  const run = async (q: Query) => {
    await q('set local role cubikal_app')
    await q(
      "select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",
      [
        owner,
        JSON.stringify({
          sub: owner,
          role: 'authenticated',
          is_anonymous: false,
        }),
      ],
    )
    return work(q)
  }
  if (local)
    return (await embedded()).transaction((tx) =>
      run(async (sql, values) => (await tx.query(sql, values)).rows as never[]),
    )
  const config = hosted()
  const { Pool } = await import('pg')
  const pool = (cache.cubikalPool ??= new Pool({
    host: config.host,
    database: 'cubikal',
    user: 'cubikal_runtime',
    password: config.runtime,
    max: 3,
    idleTimeoutMillis: 10000,
    maxLifetimeSeconds: 300,
    connectionTimeoutMillis: 6000,
    query_timeout: 12000,
  }).on('error', () => incident(crypto.randomUUID(), 'pool')))
  const client = await pool.connect()
  let discard = false
  try {
    await client.query('begin')
    await client.query("set local statement_timeout = '8s'")
    await client.query("set local lock_timeout = '4s'")
    const result = await run(
      async (sql, values) => (await client.query(sql, values)).rows,
    )
    await client.query('commit')
    return result
  } catch (e) {
    try {
      await client.query('rollback')
    } catch {
      discard = true
    }
    throw e
  } finally {
    client.release(discard)
  }
}
