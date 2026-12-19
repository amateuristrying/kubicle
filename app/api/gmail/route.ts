import { NextResponse } from 'next/server'
import { identity } from '../../../server/auth'
import { checkRequest, bytes } from '../../../server/http'
import { Problem } from '../../../server/db'
import { connect, scan, disconnect, originOf } from '../../../server/gmail'
export async function POST(req: Request) {
  const reply = (data: object, status = 200) =>
    NextResponse.json(data, {
      status,
      headers: { 'Cache-Control': 'private, no-store' },
    })
  try {
    checkRequest(req)
    const user = await identity()
    if (!user) throw new Problem('Session expired. Sign in again.', 401)
    const input = JSON.parse((await bytes(req, 1500)).toString())
    if (input.workspaceId !== user.id)
      throw new Problem('Account changed. Reload the page.', 409)
    if (input.action === 'connect')
      return reply({ url: await connect(user.id, originOf(req)) })
    if (input.action === 'scan') return reply(await scan(user.id))
    if (input.action === 'disconnect')
      return reply({ revoked: await disconnect(user.id) })
    throw new Problem('Unknown Gmail action.')
  } catch (e) {
    if (e instanceof Problem) return reply({ error: e.message }, e.status)
    return reply({ error: 'Gmail is unavailable. Please try again.' }, 503)
  }
}
