import { PGlite } from '@electric-sql/pglite'
import pg from 'pg'
import { existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const order = [
  'public.profiles',
  ...[
    'user_preferences',
    'companies',
    'private_jobs',
    'applications',
    'application_events',
    'reminders',
    'saved_jobs',
    'application_notes',
    'recruiters',
    'application_documents',
    'conversations',
  ].map((t) => 'cubikal.' + t),
]
export async function importUsers(source, dest) {
  await dest.query('begin')
  try {
    const { rows } = await source.query(
      'select id,email,created_at from auth.users',
    )
    if ((await dest.query('select id from ba_user limit 1')).rows.length)
      throw Error('Import requires an empty target')
    if (
      (
        await source.query(
          'select 1 from cubikal.application_documents limit 1',
        )
      ).rows.length
    )
      throw Error('Transfer and verify private files first')
    for (const user of rows) {
      await dest.query(
        'insert into ba_user(id,email,name,"createdAt","emailVerified") values($1,$2,$3,$4,false)',
        [user.id, user.email, user.email.split('@')[0], user.created_at],
      )
    }
    const hasMail = (
      await source.query(
        "select to_regclass('cubikal.application_mail') as present",
      )
    ).rows[0].present
    for (const table of hasMail
      ? [...order, 'cubikal.application_mail']
      : order) {
      const data = await source.query(
        'select row_to_json(t)::text as value from ' + table + ' t',
      )
      for (const { value } of data.rows) {
        const fields = Object.keys(JSON.parse(value)).filter(
          (k) =>
            ![
              'last_request',
              'last_fingerprint',
              'last_result',
              'deleting',
            ].includes(k),
        )
        if (!fields.every((k) => /^[a-z_]+$/.test(k)))
          throw Error('Unexpected source columns')
        await dest.query(
          'insert into ' +
            table +
            '(' +
            fields.join(',') +
            ') select ' +
            fields.join(',') +
            ' from json_populate_record(null::' +
            table +
            ',$1)',
          [value],
        )
      }
      if (
        Number(
          (await dest.query('select count(*) n from ' + table)).rows[0].n,
        ) !== data.rows.length
      )
        throw Error('Row count mismatch')
    }
    await dest.query('commit')
  } catch (e) {
    await dest.query('rollback')
    throw e
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2]
  if (
    !dir ||
    !existsSync(dir + '/PG_VERSION') ||
    !process.env.PGHOST ||
    process.env.PGDATABASE !== 'cubikal'
  )
    throw Error('Supply an offline copy and an explicit destination')
  const source = await PGlite.create(dir)
  const c = new pg.Client()
  await c.connect()
  try {
    await importUsers(source, c)
  } finally {
    await source.close()
    await c.end()
  }
}
