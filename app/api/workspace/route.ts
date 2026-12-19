import { disconnect } from '../../../server/gmail'
import { checkRequest, bytes } from '../../../server/http'
import { limit } from '../../../server/identity'
import { exportFile } from '../../../server/storage'
import { incident } from '../../../server/monitor'
import { APIError } from 'better-auth/api'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { local, Problem } from '../../../server/db'
import {
  authenticate,
  identity,
  authAction,
  reauthenticate,
  erase,
} from '../../../server/auth'
import { workspace } from '../../../server/workspace'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
async function handle(req: NextRequest) {
  const id = crypto.randomUUID(),
    started = Date.now()
  const reply = (data: object, status = 200) =>
    NextResponse.json(
      { local, ...data },
      {
        status,
        headers: { 'X-Request-Id': id, 'Cache-Control': 'private, no-store' },
      },
    )
  try {
    checkRequest(req)
    if (req.method === 'GET') {
      const user = await identity()
      return reply(user ? await workspace(user) : { workspace: null })
    }
    const text = (await bytes(req, 240000)).toString('utf8')
    const body = z.record(z.string(), z.unknown()).parse(JSON.parse(text))
    const action = z.string().parse(body.action)
    const ip = req.headers.get('x-real-ip') || 'loopback'
    if (!local && !['export', 'deleteAccount'].includes(action))
      await limit(action, body.email, ip)
    if (['signup', 'login'].includes(action)) {
      const user = await authenticate(action, body)
      return reply(
        user ? await workspace(user) : { workspace: null, verify: true },
      )
    }
    if (
      ['logout', 'recoveryKey', 'sendCode', 'reset', 'verify'].includes(action)
    ) {
      const result = await authAction(body)
      const user = await identity()
      return reply({
        ...result,
        ...(user ? await workspace(user) : { workspace: null }),
      })
    }
    const user = await identity()
    if (!user) throw new Problem('Session expired. Please sign in again.', 401)
    if (action === 'deleteAccount' || action === 'export') {
      if (!local) await limit(action, user.id, ip)
      await reauthenticate(user, body)
      if (action === 'export') {
        const data = await workspace(user)
        return reply(
          local
            ? data
            : { ...data, download: await exportFile(data.workspace) },
        )
      }
      if (body.confirm !== 'DELETE')
        throw new Problem('Type DELETE to confirm.')
      await disconnect(user.id)
      await erase(user, body)
      return reply({ workspace: null })
    }
    return reply(await workspace(user, body))
  } catch (e) {
    if (e instanceof APIError && e.statusCode < 500)
      return reply(
        { error: 'Invalid or expired code. Request a new code and retry.' },
        400,
      )
    if (e instanceof Problem && e.status >= 500) incident(id, 'deletion')
    if (e instanceof Problem) return reply({ error: e.message }, e.status)
    if (e instanceof z.ZodError)
      return reply(
        { error: e.issues[0].path.join(' ') + ' · ' + e.issues[0].message },
        400,
      )
    if (e instanceof SyntaxError)
      return reply({ error: 'Invalid request.' }, 400)
    incident(id, 'workspace', (e as { code?: string })?.code)
    return reply(
      {
        error:
          'The workspace is unavailable. Your changes have not been confirmed. Try again.',
      },
      503,
    )
  } finally {
    if (!local)
      console.info(
        JSON.stringify({
          event: 'workspace',
          requestId: id,
          elapsed: Date.now() - started,
        }),
      )
  }
}
export { handle as GET, handle as POST }
