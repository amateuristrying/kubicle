import { createServer } from 'node:http'

export function serverFor(handle, log = console.info) {
  return createServer({ headersTimeout: 10000, requestTimeout: 15000 }, async (req, res) => {
    const start = performance.now()
    const abort = new AbortController()
    res.on('close', () => { if (!res.writableEnded) abort.abort() })
    const path = req.url?.split('?')[0]
    const route = ['/health', '/v1/me'].includes(path) ? path : 'unknown'
    try {
      if (req.headersDistinct.authorization?.length > 1 || route === 'unknown') {
        res.writeHead(route === 'unknown' ? 404 : 400, {
          'Content-Type': 'application/json', 'Cache-Control': 'no-store',
          'X-Request-Id': crypto.randomUUID(),
        })
        res.end(JSON.stringify({ error: { code: route === 'unknown' ? 'not_found' : 'bad_request' } }))
        return
      }
      const response = await handle(new Request('http://localhost' + req.url, {
        method: req.method === 'GET' ? 'GET' : 'POST',
        headers: { authorization: req.headers.authorization ?? '' },
        signal: abort.signal,
      }))
      res.writeHead(response.status, Object.fromEntries(response.headers))
      res.end(await response.text())
    } catch {
      if (!res.headersSent) res.writeHead(503, {
        'Content-Type': 'application/json', 'Cache-Control': 'no-store',
        'X-Request-Id': crypto.randomUUID(),
      })
      res.end('{"error":{"code":"unavailable"}}')
    } finally {
      log(JSON.stringify({ route, status: res.statusCode, ms: Math.round(performance.now() - start),
        requestId: res.getHeader('X-Request-Id') }))
    }
  })
}
