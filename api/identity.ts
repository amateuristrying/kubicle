type Config = Readonly<{ origin: string; key: string }>
type Transport = (url: URL, init: RequestInit) => Promise<Response>
type ErrorCode = 'unauthorized' | 'unavailable' | 'not_found' | 'method_not_allowed' | 'bad_request'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function config(origin: string, key: string): Config {
  const url = new URL(origin)
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if ((url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Expected a secure Supabase origin or local development URL')
  }
  // A privileged credential must never replace the user token or the public API key.
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
    throw new Error('Expected a Supabase publishable key')
  }
  return { origin: url.origin, key }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function createApi(project: Config, send: Transport = fetch) {
  return async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const headers = new Headers({
      'Cache-Control': 'private, no-store',
      'X-Request-Id': crypto.randomUUID(),
      'X-Content-Type-Options': 'nosniff',
    })
    const fail = (status: number, code: ErrorCode) => {
      if (status === 401) headers.set('WWW-Authenticate', 'Bearer')
      if (status === 405) headers.set('Allow', 'GET')
      return Response.json({ error: { code } }, { status, headers })
    }
    if (!['/health', '/v1/me'].includes(url.pathname)) return fail(404, 'not_found')
    if (request.method !== 'GET') return fail(405, 'method_not_allowed')
    if (url.search) return fail(400, 'bad_request')
    if (url.pathname === '/health') return Response.json({ status: 'ok' }, { headers })

    const authorization = request.headers.get('authorization')
    if (!authorization || authorization.length > 8192 ||
        !/^Bearer [a-z0-9_-]+\.[a-z0-9_-]+\.[a-z0-9_-]+$/i.test(authorization)) {
      return fail(401, 'unauthorized')
    }
    // Never trust decoded claims. Both calls use the same user session and deadline.
    const options: RequestInit = {
      headers: { authorization, apikey: project.key, accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(6000)]),
    }
    const unavailable = () => fail(503, 'unavailable')
    try {
      const auth = await send(new URL('/auth/v1/user', project.origin), options)
      if ([401, 403].includes(auth.status)) return fail(401, 'unauthorized')
      if (auth.status !== 200) return unavailable()
      const user: unknown = await auth.json()
      if (!record(user) || typeof user.id !== 'string' || !uuid.test(user.id)) return unavailable()
      if (user.is_anonymous !== false || user.role !== 'authenticated') return fail(401, 'unauthorized')

      const endpoint = new URL('/rest/v1/profiles', project.origin)
      endpoint.searchParams.set('select', 'user_id,display_name,time_zone')
      endpoint.searchParams.set('user_id', 'eq.' + user.id)
      const result = await send(endpoint, options)
      if (result.status === 401) return fail(401, 'unauthorized')
      if (result.status !== 200) return unavailable()
      const rows: unknown = await result.json()
      if (!Array.isArray(rows) || rows.length > 1) return unavailable()
      if (rows.length === 0) return Response.json({ userId: user.id, profile: null }, { headers })
      const row: unknown = rows[0]
      if (!record(row) || row.user_id !== user.id ||
          !(row.display_name === null || (typeof row.display_name === 'string' &&
            row.display_name.trim().length > 0 && Array.from(row.display_name).length <= 100)) ||
          typeof row.time_zone !== 'string' || row.time_zone.length > 64) return unavailable()
      // Reject unknown zones before returning an unusable profile.
      new Intl.DateTimeFormat('en', { timeZone: row.time_zone })
      return Response.json({
        userId: user.id,
        profile: { displayName: row.display_name, timeZone: row.time_zone },
      }, { headers })
    } catch {
      // Network errors and provider payloads can contain credentials or private data.
      return unavailable()
    }
  }
}
