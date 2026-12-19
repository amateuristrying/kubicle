import pg from 'pg'
import { S3Client, DeleteObjectCommand } from '@aws-sdk/client-s3'
import { setTimeout as wait } from 'node:timers/promises'
import { writeFile } from 'node:fs/promises'
import { runOne, deliverReminder } from './queue.mjs'
const pool = new pg.Pool({
  max: 2,
  connectionTimeoutMillis: 5000,
  statement_timeout: 30000,
})
pool.on('error', () => console.error('worker_connection_failed'))
const s3 = new S3Client({ maxAttempts: 2 })
const handlers = {
  reminder: deliverReminder,
  purge: async (key) => {
    if (!/^[a-f0-9-]{36}\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.pdf$/.test(key))
      throw Error('Unexpected path')
    await s3.send(
      new DeleteObjectCommand({
        Bucket: process.env.DOCUMENT_BUCKET,
        Key: 'users/' + key,
      }),
      { abortSignal: AbortSignal.timeout(15000) },
    )
  },
}
let stop = false,
  nextMaintenance = 0
for (const sig of ['SIGTERM', 'SIGINT'])
  process.on(sig, () => {
    stop = true
  })
while (!stop) {
  try {
    if (Date.now() >= nextMaintenance) {
      await pool.query('select ops.maintain()')
      nextMaintenance = Date.now() + 3600000
    }
    const worked = await runOne(pool, handlers)
    await writeFile('/tmp/worker-ready', String(Date.now()))
    if (!worked) await wait(5000)
  } catch {
    console.error('worker_unavailable')
    await wait(10000)
  }
}
await pool.end()
