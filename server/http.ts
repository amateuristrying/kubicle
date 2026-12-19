import { Problem, local } from './db'
import { hosted } from './environment'
export function checkRequest(req: Request, type = 'application/json') {
  const host = req.headers.get('host') ?? ''
  const origin = local ? 'http://' + host : hosted().origin
  if (
    local
      ? !/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)
      : host !== new URL(origin).host
  )
    throw new Problem('Unexpected host.', 403)
  if (
    req.method !== 'GET' &&
    (req.headers.get('origin') !== origin ||
      req.headers.get('content-type')?.split(';')[0] !== type)
  )
    throw new Problem('Invalid request origin.', 403)
}
export async function bytes(req: Request, max: number) {
  const reader = req.body?.getReader()
  if (!reader) throw new Problem('Missing body.')
  const chunks: Uint8Array[] = []
  let n = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    n += value.length
    if (n > max) {
      await reader.cancel()
      throw new Problem('File or entry is too large.', 413)
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}
