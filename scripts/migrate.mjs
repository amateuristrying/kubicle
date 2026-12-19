import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import pg from 'pg'
import { pathToFileURL } from 'node:url'

export async function migrate(c) {
  await c.query('select pg_advisory_lock(87045323)')
  try {
    await c.query(
      'create table if not exists public.cubikal_migrations (name text primary key, checksum text not null, applied_at timestamptz default now())',
    )
    const files = [
      'db/bootstrap.sql',
      ...readdirSync('db/migrations')
        .filter((f) => /^\d+_\w+\.sql$/.test(f))
        .sort()
        .map((f) => 'db/migrations/' + f),
      'db/services.sql',
    ]
    for (const name of files) {
      const sql = readFileSync(name, 'utf8')
      const hash = createHash('sha256').update(sql).digest('hex')
      const {
        rows: [row],
      } = await c.query(
        'select checksum from public.cubikal_migrations where name=$1',
        [name],
      )
      if (row) {
        if (row.checksum !== hash) throw Error('Migration drift: ' + name)
        continue
      }
      if (
        name.includes('/migrations/') &&
        !/^begin;[\s\S]*commit;\s*$/i.test(sql)
      )
        throw Error('Expected transaction')
      await c.query('begin')
      try {
        await c.query("set local lock_timeout='5s'")
        await c.query(sql.replace(/^begin;/i, '').replace(/commit;\s*$/i, ''))
        await c.query(
          'insert into public.cubikal_migrations(name,checksum) values($1,$2)',
          [name, hash],
        )
        await c.query('commit')
      } catch (e) {
        await c.query('rollback')
        throw e
      }
    }
  } finally {
    await c.query('select pg_advisory_unlock(87045323)')
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const c = new pg.Client()
  await c.connect()
  try {
    await migrate(c)
    for (const role of ['runtime', 'identity', 'worker', 'backup']) {
      const password = process.env[role.toUpperCase() + '_PASSWORD']
      if (!/^[a-f0-9]{64}$/.test(password ?? ''))
        throw Error('Expected random 32-byte role secret')
      await c.query(
        'alter role cubikal_' + role + " password '" + password + "'",
      )
    }
  } finally {
    await c.end()
  }
}
