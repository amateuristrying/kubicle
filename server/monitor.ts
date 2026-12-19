import { after } from 'next/server'
export function incident(
  id: string,
  area: 'workspace' | 'health' | 'pool' | 'deletion',
  code?: unknown,
) {
  const event = {
    event: 'cubikal.failure',
    area,
    requestId: id,
    code:
      typeof code === 'string' && /^[A-Z0-9]{5}$/.test(code) ? code : undefined,
    at: new Date().toISOString(),
  }
  console.error(JSON.stringify(event))
  const target = process.env.CUBIKAL_ALERT_URL
  if (area === 'pool' || !target?.startsWith('https://')) return
  after(async () => {
    try {
      const response = await fetch(target, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'error',
        body: JSON.stringify(event),
        signal: AbortSignal.timeout(3000),
      })
      if (!response.ok) throw new Error()
    } catch {
      console.error(
        JSON.stringify({ event: 'cubikal.alert_failed', requestId: id }),
      )
    }
  })
}
