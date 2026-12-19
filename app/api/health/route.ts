import { local, embedded, transaction } from '../../../server/db'
import { accounts } from '../../../server/identity'
import { incident } from '../../../server/monitor'
export const dynamic = 'force-dynamic'
export async function GET() {
  const headers = { 'Cache-Control': 'no-store' }
  try {
    if (local) await (await embedded()).query('select 1')
    else {
      await accounts().pool.query('select 1 from ba_session limit 0')
      await transaction(crypto.randomUUID(), (q) =>
        q('select deleting,last_request from cubikal.user_preferences limit 0'),
      )
    }
    return Response.json({ status: 'ok' }, { headers })
  } catch {
    incident(crypto.randomUUID(), 'health')
    return Response.json({ status: 'unavailable' }, { status: 503, headers })
  }
}
