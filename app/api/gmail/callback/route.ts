import { NextResponse } from 'next/server'
import { identity } from '../../../../server/auth'
import { checkRequest } from '../../../../server/http'
import { finish, originOf } from '../../../../server/gmail'
export async function GET(req: Request) {
  try {
    checkRequest(req)
  } catch {
    return new Response(null, { status: 403 })
  }
  const origin = originOf(req)
  let result = 'failed'
  try {
    const user = await identity()
    if (user)
      result = (await finish(user.id, origin, new URL(req.url).searchParams))
        ? 'connected'
        : 'cancelled'
  } catch {
    /* never include provider errors or codes in redirects */
  }
  return NextResponse.redirect(origin + '/#gmail/' + result, {
    status: 303,
    headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  })
}
