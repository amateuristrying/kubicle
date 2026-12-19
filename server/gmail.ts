import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto'
import { cookies } from 'next/headers'
import { local, Problem, transaction } from './db'
import { hosted } from './environment'
import { detect, query, type Suggestion } from '../lib/mail'
import { z } from 'zod'

const scope = 'https://www.googleapis.com/auth/gmail.readonly'
const api = 'https://gmail.googleapis.com/gmail/v1/users/me/'
const random = () => randomBytes(32).toString('base64url')
const hash = (s: string) => createHash('sha256').update(s).digest('hex')
export function configured() {
  return !!(
    process.env.GMAIL_CLIENT_ID &&
    process.env.GMAIL_CLIENT_SECRET &&
    /^[0-9a-f]{64}$/i.test(process.env.GMAIL_TOKEN_KEY || '')
  )
}
function settings() {
  if (!configured())
    throw new Problem('Google sign-in for Gmail is not configured yet.', 503)
  return {
    client_id: process.env.GMAIL_CLIENT_ID!,
    client_secret: process.env.GMAIL_CLIENT_SECRET!,
  }
}
function seal(context: string, value: unknown) {
  settings()
  const iv = randomBytes(12)
  const cipher = createCipheriv(
    'aes-256-gcm',
    Buffer.from(process.env.GMAIL_TOKEN_KEY!, 'hex'),
    iv,
  )
  cipher.setAAD(Buffer.from(context))
  return Buffer.concat([
    iv,
    cipher.update(JSON.stringify(value)),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString('base64url')
}
function unseal(context: string, data: string) {
  settings()
  try {
    const bytes = Buffer.from(data, 'base64url')
    const cipher = createDecipheriv(
      'aes-256-gcm',
      Buffer.from(process.env.GMAIL_TOKEN_KEY!, 'hex'),
      bytes.subarray(0, 12),
    )
    cipher.setAAD(Buffer.from(context))
    cipher.setAuthTag(bytes.subarray(-16))
    return JSON.parse(
      Buffer.concat([
        cipher.update(bytes.subarray(12, -16)),
        cipher.final(),
      ]).toString(),
    )
  } catch {
    throw new Problem(
      'Gmail connection or preview expired. Please try again.',
      403,
    )
  }
}
export const originOf = (req: Request) =>
  local ? 'http://' + req.headers.get('host') : hosted().origin
const callback = (origin: string) => origin + '/api/gmail/callback'
const stateCookie = local ? 'cubikal.google' : '__Host-cubikal.google'
async function binding(owner: string) {
  const jar = await cookies()
  return (
    'oauth:' +
    owner +
    ':' +
    hash(
      jar
        .getAll()
        .filter(
          (c) =>
            c.name === 'cubikal.local' ||
            c.name.includes('cubikal.session_token'),
        )
        .map((c) => c.value)
        .join('|'),
    )
  )
}
export async function connect(owner: string, origin: string) {
  const state = random(),
    verifier = random()
  const params = new URLSearchParams({
    client_id: settings().client_id,
    redirect_uri: callback(origin),
    response_type: 'code',
    scope,
    access_type: 'offline',
    prompt: 'select_account consent',
    state,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  })
  ;(await cookies()).set(
    stateCookie,
    seal(await binding(owner), {
      state,
      origin,
      verifier,
      until: Date.now() + 600000,
    }),
    { path: '/', maxAge: 600, httpOnly: true, secure: !local, sameSite: 'lax' },
  )
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + params
}
async function google(url: string, init: RequestInit) {
  const res = await fetch(url, {
    ...init,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  })
  if (!res.ok) {
    await res.body?.cancel()
    throw new Problem(
      [400, 401, 403].includes(res.status)
        ? 'Gmail access expired or was denied. Disconnect and reconnect Gmail.'
        : 'Gmail could not complete the request. Please retry later.',
      502,
    )
  }
  return res
}
async function token(params: Record<string, string>) {
  const data = await (
    await google('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({ ...settings(), ...params }),
    })
  ).json()
  if (!data.access_token || (data.scope && data.scope !== scope))
    throw new Problem('Unexpected Google permissions. Please reconnect.')
  return data
}
const read = async (path: string, access: string) =>
  (
    await google(api + path, { headers: { Authorization: 'Bearer ' + access } })
  ).json()
export async function finish(
  owner: string,
  origin: string,
  params: URLSearchParams,
) {
  const jar = await cookies()
  const state = unseal(await binding(owner), jar.get(stateCookie)?.value || '')
  if (
    state.state !== params.get('state') ||
    state.origin !== origin ||
    Date.now() > state.until
  )
    throw new Problem('Invalid authorization.', 403)
  jar.delete(stateCookie)
  const code = params.get('code')
  if (!code) return false
  const result = await token({
    code,
    redirect_uri: callback(origin),
    grant_type: 'authorization_code',
    code_verifier: state.verifier,
  })
  if (!result.refresh_token || result.scope !== scope)
    throw new Problem('Please reconnect Gmail.')
  const email = z
    .email()
    .parse(
      (await read('profile?fields=emailAddress', result.access_token))
        .emailAddress,
    )
  await transaction(owner, async (q) => {
    const saved = await q(
      'insert into cubikal.mail_connections(email,sealed_token) select $1,$2 from cubikal.user_preferences where not deleting on conflict do nothing returning email',
      [email, seal('refresh:' + owner, result.refresh_token)],
    )
    if (!saved.length) throw new Problem('Connection changed.')
  })
  return true
}
export async function disconnect(owner: string) {
  const [old] = await transaction(owner, (q) =>
    q<{ sealed_token: string }>(
      'delete from cubikal.mail_connections returning sealed_token',
    ),
  )
  if (!old) return true
  try {
    const response = await google('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      body: new URLSearchParams({
        token: unseal('refresh:' + owner, old.sealed_token),
      }),
    })
    await response.body?.cancel()
    return true
  } catch {
    return false
  }
}

type Part = {
  mimeType?: string
  filename?: string
  body?: { data?: string; attachmentId?: string }
  parts?: Part[]
}
function plain(p: Part): string {
  if (p.filename || p.body?.attachmentId) return ''
  if (p.mimeType === 'text/plain' && p.body?.data)
    return Buffer.from(p.body.data.slice(0, 32000), 'base64url')
      .toString('utf8')
      .replaceAll('\u0000', '')
  for (const child of p.parts || []) {
    const found = plain(child)
    if (found) return found
  }
  return ''
}
export async function scan(owner: string) {
  const [conn] = await transaction(owner, (q) =>
    q<{ email: string; sealed_token: string }>(
      "update cubikal.mail_connections set last_scan=now() where last_scan is null or last_scan<now()-interval '15 seconds' returning email,sealed_token",
    ),
  )
  if (!conn)
    throw new Problem(
      'Connect Gmail or wait 15 seconds before searching again.',
      429,
    )
  const { access_token } = await token({
    grant_type: 'refresh_token',
    refresh_token: unseal('refresh:' + owner, conn.sealed_token),
  })
  const list = await read(
    'messages?' +
      new URLSearchParams({
        q: query,
        maxResults: '40',
        fields: 'messages(id,threadId),nextPageToken',
      }),
    access_token,
  )
  const known = new Set(
    (
      await transaction(owner, (q) =>
        q<{ source_key: string }>(
          'select source_key from cubikal.application_mail',
        ),
      )
    ).map((m) => m.source_key),
  )
  const key = (id: string) =>
    'gmail-' + hash(owner + ':' + conn.email + ':' + id)
  const todo = (list.messages || []).filter(
    (m: { id: string }) => !known.has(key(m.id)),
  )
  const matches: Suggestion[] = []
  const deadline = Date.now() + 24000
  const part = 'mimeType,filename,body(attachmentId,data)'
  const fields =
    'internalDate,snippet,payload(headers,' +
    part +
    ',parts(' +
    part +
    ',parts(' +
    part +
    ')))'
  let skipped = 0
  async function worker() {
    while (todo.length) {
      if (Date.now() > deadline) {
        skipped += todo.length
        todo.length = 0
        return
      }
      const { id, threadId } = todo.shift()
      // Fetch only small messages. Never resolve attachment IDs or load remote HTML.
      const path = 'messages/' + encodeURIComponent(id)
      const meta = await read(
        path + '?format=full&fields=sizeEstimate',
        access_token,
      )
      if (!meta.sizeEstimate || meta.sizeEstimate > 750000) {
        skipped++
        continue
      }
      const message = await read(
        path + '?format=full&fields=' + encodeURIComponent(fields),
        access_token,
      )
      const header = (name: string) =>
        message.payload.headers?.find(
          (h: { name: string }) => h.name.toLowerCase() === name,
        )?.value || ''
      const detected = detect(
        header('subject'),
        plain(message.payload) || message.snippet || '',
        header('from'),
      )
      if (!detected) continue
      const evidence = {
        source_key: key(id),
        thread_key: threadId ? key(threadId) : null,
        received_at: new Date(Number(message.internalDate)).toISOString(),
        sender: detected.sender,
        subject: detected.subject,
      }
      matches.push({
        ...detected,
        ...evidence,
        proof: seal('preview:' + owner + ':' + hash(conn.sealed_token), {
          ...evidence,
          until: Date.now() + 3600000,
        }),
      })
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  if (
    !(
      await transaction(owner, (q) =>
        q('select 1 from cubikal.mail_connections where sealed_token=$1', [
          conn.sealed_token,
        ]),
      )
    ).length
  )
    throw new Problem('Connection changed. Reload the page.')
  return {
    matches: matches.sort((a, b) => a.received_at.localeCompare(b.received_at)),
    limited: !!list.nextPageToken,
    skipped,
  }
}
export function verifyPreview(
  owner: string,
  data: Suggestion,
  sealedToken: string,
) {
  const receipt = unseal(
    'preview:' + owner + ':' + hash(sealedToken),
    data.proof || '',
  )
  if (
    receipt.until < Date.now() ||
    (
      ['source_key', 'thread_key', 'received_at', 'sender', 'subject'] as const
    ).some((k) => receipt[k] !== data[k])
  )
    throw new Problem('Search Gmail again to refresh this preview.', 403)
}
