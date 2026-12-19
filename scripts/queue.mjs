import { randomUUID } from 'node:crypto'
// Work is leased for two minutes. The lease token fences stale workers.
export async function runOne(pool, handlers) {
  const lease = randomUUID()
  const {
    rows: [job],
  } = await pool.query(
    `update ops.jobs set attempts=attempts+1,lease=$1,state='running',
  updated_at=now(),run_at=now()+interval '2 minutes'
  where id=(select id from ops.jobs where state in ('queued','running') and run_at<=now()
  order by run_at for update skip locked limit 1) returning *`,
    [lease],
  )
  if (!job) return false
  const client = await pool.connect()
  try {
    await client.query('begin')
    const locked = await client.query(
      'select 1 from ops.jobs where id=$1 and lease=$2 for update',
      [job.id, lease],
    )
    if (locked.rowCount) {
      if (job.attempts > 5) throw Error('Retry limit')
      await handlers[job.kind](job.target, client)
      await client.query(
        "update ops.jobs set state='done',lease=null,last_error=null,updated_at=now() where id=$1",
        [job.id],
      )
    }
    await client.query('commit')
  } catch {
    await client.query('rollback')
    await client.query(
      `update ops.jobs set state=case when attempts>=5 then 'failed' else 'queued' end,
   run_at=now()+make_interval(secs=>power(2,attempts)*15),last_error='handler_failed',lease=null,updated_at=now()
   where id=$1 and lease=$2`,
      [job.id, lease],
    )
    console.error(
      JSON.stringify({
        event: 'job_failed',
        kind: job.kind,
        attempt: job.attempts,
      }),
    )
  } finally {
    client.release()
  }
  return true
}
export const deliverReminder = (id, c) =>
  c.query('select ops.deliver($1)', [id])
